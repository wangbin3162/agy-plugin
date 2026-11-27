/**
 * agy-plugin 安装器与 daemon 共用的小工具。
 * daemon 命令行只认 agy-plugin 自己的包装脚本和 core/daemon.mjs。
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const DEFAULT_ALLOWED_ORIGINS = [
  'http://127.0.0.1',
  'https://127.0.0.1',
  'http://localhost',
  'https://localhost',
  'vscode-file://',
  'plugin://swarm--'
];

export const NON_HOST_CMD_RE =
  /--type=|--crashpad|--utility-sub-type=|--import=|sidecar_sdk|--ms-enable-electron-run-as-node/i;

const NON_DAEMON_NODE_FLAGS_RE = /(?:^|\s)(?:--once|--test|-e|--eval|-p|--print|-c|--check)(?:\s|=|$)/i;
const INSTALLER_SCRIPT_RE = /(?:^|[\s"'/\\])install\.mjs(?:["'\s]|$)/i;
const AGY_WRAPPER_RE = /(?:^|[\s"'/\\])agy-plugin-daemon\.mjs(?:["'\s]|$)/i;
const AGY_DAEMON_RE = /(?:^|[\s"'/\\])agy-plugin[/\\](?:core[/\\])?daemon\.mjs(?:["'\s]|$)/i;

export function stripUtf8Bom(raw) {
  if (typeof raw !== 'string') return '';
  return raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
}

export function sleepSync(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return;
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.round(ms));
  } catch {}
}

export function isPidAlive(pid) {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

export function parsePosixEtimeSeconds(raw) {
  const s = String(raw || '').trim();
  if (!s) return Infinity;
  let days = 0;
  let rest = s;
  const dashIdx = s.indexOf('-');
  if (dashIdx !== -1) {
    days = parseInt(s.slice(0, dashIdx), 10);
    if (!Number.isFinite(days)) return Infinity;
    rest = s.slice(dashIdx + 1);
  }
  const parts = rest.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n))) return Infinity;
  if (parts.length === 3) return days * 86400 + parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return days * 86400 + parts[0] * 60 + parts[1];
  if (parts.length === 1) return days * 86400 + parts[0];
  return Infinity;
}

export function isAllowedOrigin(urlStr, allowedOrigins = DEFAULT_ALLOWED_ORIGINS) {
  if (!urlStr || typeof urlStr !== 'string') return false;
  const origins = Array.isArray(allowedOrigins) ? allowedOrigins : DEFAULT_ALLOWED_ORIGINS;
  return origins.some((prefix) => urlStr.startsWith(prefix));
}

export function readPortFromFile(portFile) {
  try {
    const raw = fs.readFileSync(portFile, 'utf8').trim();
    const port = parseInt(raw.split(/\r?\n/)[0], 10);
    return Number.isFinite(port) && port > 0 ? port : null;
  } catch {
    return null;
  }
}

export function fetchTargetsFromPort(port, timeoutMs = 450) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/json/list', timeout: timeoutMs }, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch {
          resolve([]);
        }
      });
    });
    req.on('error', () => resolve([]));
    req.on('timeout', () => {
      req.destroy();
      resolve([]);
    });
  });
}

function skipJsoncTrivia(raw, startIdx) {
  let k = startIdx;
  const len = raw.length;
  while (k < len) {
    if (/\s/.test(raw[k])) {
      k++;
    } else if (raw[k] === '/' && raw[k + 1] === '/') {
      k += 2;
      while (k < len && raw[k] !== '\n') k++;
    } else if (raw[k] === '/' && raw[k + 1] === '*') {
      k += 2;
      while (k + 1 < len && !(raw[k] === '*' && raw[k + 1] === '/')) k++;
      k += 2;
    } else {
      break;
    }
  }
  return k;
}

export function inspectJsoncRootObject(raw, targetProp = 'remote-debugging-port') {
  let i = 0;
  const len = raw.length;
  let depth = 0;
  let openBraceIdx = -1;
  let closeBraceIdx = -1;
  let hasTopProps = false;
  let hasRemoteDebuggingPort = false;
  let targetIntValue = null;

  while (i < len) {
    const ch = raw[i];
    const next = i + 1 < len ? raw[i + 1] : '';

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && raw[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i + 1 < len && !(raw[i] === '*' && raw[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (ch === '"') {
      i++;
      let val = '';
      while (i < len) {
        if (raw[i] === '\\') {
          val += raw.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (raw[i] === '"') {
          i++;
          break;
        }
        val += raw[i++];
      }
      if (depth === 1 && openBraceIdx !== -1 && closeBraceIdx === -1) {
        hasTopProps = true;
        if (val === targetProp) {
          const k = skipJsoncTrivia(raw, i);
          if (raw[k] === ':') {
            hasRemoteDebuggingPort = true;
            const vStart = skipJsoncTrivia(raw, k + 1);
            const numMatch = raw.slice(vStart).match(/^(\d+)/);
            if (numMatch) {
              const parsed = parseInt(numMatch[1], 10);
              if (Number.isFinite(parsed) && parsed > 0) targetIntValue = parsed;
            }
          }
        }
      }
      continue;
    }

    if (ch === '{') {
      if (depth === 0 && openBraceIdx === -1) openBraceIdx = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && openBraceIdx !== -1 && closeBraceIdx === -1) closeBraceIdx = i;
    } else if (depth === 1 && openBraceIdx !== -1 && closeBraceIdx === -1 && !/\s/.test(ch)) {
      hasTopProps = true;
    }
    i++;
  }

  return { openBraceIdx, closeBraceIdx, hasTopProps, hasRemoteDebuggingPort, targetIntValue };
}

export function extractJsoncNumberProperty(raw, propName = 'remote-debugging-port') {
  if (!raw || typeof raw !== 'string') return null;
  return inspectJsoncRootObject(raw, propName).targetIntValue;
}

function isNodeCommandLine(cmdLine) {
  const s = String(cmdLine || '').trim();
  if (!s) return false;
  const quoted = s.match(/^(["'])(.+?)\1(?:\s|$)/);
  if (quoted) {
    const base = path.basename(quoted[2].replace(/\\/g, '/')).toLowerCase();
    return base === 'node' || base === 'node.exe' || base === 'nodejs';
  }
  const tokens = s.split(/\s+/);
  const firstBase = path.basename(tokens[0].replace(/\\/g, '/')).toLowerCase();
  if (firstBase === 'node' || firstBase === 'node.exe' || firstBase === 'nodejs') return true;
  if (firstBase === 'env' && tokens.length >= 2) {
    for (let i = 1; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (!tok || tok.startsWith('-') || tok.includes('=')) continue;
      const binBase = path.basename(tok.replace(/\\/g, '/')).toLowerCase();
      return binBase === 'node' || binBase === 'node.exe' || binBase === 'nodejs';
    }
  }
  return false;
}

export function isDaemonCommandLine(cmdLine, { extraPatterns = [] } = {}) {
  const s = String(cmdLine || '').trim();
  if (!s || !isNodeCommandLine(s)) return false;
  if (NON_DAEMON_NODE_FLAGS_RE.test(s) || INSTALLER_SCRIPT_RE.test(s)) return false;
  if (AGY_WRAPPER_RE.test(s) || AGY_DAEMON_RE.test(s)) return true;
  const lower = s.toLowerCase();
  return (Array.isArray(extraPatterns) ? extraPatterns : []).some((pat) => {
    const token = String(pat || '').trim().toLowerCase();
    return token.includes('agy-plugin') && lower.includes(token);
  });
}

export function getDaemonPidCandidateDirs({ tmpDir = os.tmpdir(), env = process.env } = {}) {
  const raw = [tmpDir];
  if (env?.TMPDIR) raw.push(env.TMPDIR);
  raw.push('/tmp');
  const seen = new Set();
  const dirs = [];
  for (const item of raw) {
    const trimmed = String(item || '').trim();
    if (!trimmed) continue;
    const normalized = trimmed.replace(/[\\/]+$/, '') || trimmed;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    dirs.push(normalized);
  }
  return dirs;
}

export function parseDaemonPidsFromPsOutput(psStdout, { excludePids = [] } = {}) {
  const exclude = new Set(
    (Array.isArray(excludePids) ? excludePids : []).map((p) => Number(p)).filter((p) => Number.isInteger(p) && p > 0)
  );
  const pids = new Set();
  for (const line of String(psStdout || '').split(/\r?\n/)) {
    const m = line.trim().match(/^(\d+)\s+(.+)$/);
    if (!m) continue;
    const pid = parseInt(m[1], 10);
    if (!Number.isInteger(pid) || pid <= 0 || exclude.has(pid)) continue;
    if (isDaemonCommandLine(m[2])) pids.add(pid);
  }
  return [...pids].sort((a, b) => a - b);
}

export function findRunningDaemonPids({
  platform = process.platform,
  excludePids = [process.pid],
  spawnSyncImpl = spawnSync
} = {}) {
  if (platform !== 'darwin' && platform !== 'linux') return [];
  try {
    const res = spawnSyncImpl('ps', ['-axww', '-o', 'pid=,command='], { encoding: 'utf8', timeout: 3000 });
    if (!res?.error && res?.status === 0) {
      return parseDaemonPidsFromPsOutput(res.stdout, { excludePids });
    }
  } catch {}
  return [];
}

export function inspectDaemonPidStatus(
  pid,
  _extraPatterns = [],
  {
    platform = process.platform,
    excludePids = [process.pid],
    isAliveImpl = isPidAlive,
    spawnSyncImpl = spawnSync
  } = {}
) {
  const exclude = new Set(
    (Array.isArray(excludePids) ? excludePids : []).map((p) => Number(p)).filter((p) => Number.isInteger(p) && p > 0)
  );
  if (!Number.isInteger(pid) || pid <= 0 || exclude.has(pid)) return 'other';
  if (!isAliveImpl(pid)) return 'dead';
  if (platform !== 'darwin' && platform !== 'linux') return 'unknown';
  try {
    const res = spawnSyncImpl('ps', ['-ww', '-p', String(pid), '-o', 'args='], { encoding: 'utf8', timeout: 3000 });
    if (res?.error) return 'unknown';
    if (res?.status !== 0) return isAliveImpl(pid) ? 'unknown' : 'dead';
    const argsOut = String(res.stdout || '').trim();
    if (!argsOut) return isAliveImpl(pid) ? 'unknown' : 'dead';
    return isDaemonCommandLine(argsOut) ? 'daemon' : 'other';
  } catch {
    return 'unknown';
  }
}

export function isConfirmedDaemonPid(pid, extraPatterns = [], options = {}) {
  return inspectDaemonPidStatus(pid, extraPatterns, options) === 'daemon';
}

export function terminateDaemonPids(
  pids,
  {
    excludePids = [process.pid],
    killImpl = (p, sig) => process.kill(p, sig),
    isAliveImpl = isPidAlive,
    sleepImpl = sleepSync,
    waitMs = 1500,
    forceWaitMs = 500,
    pollIntervalMs = 75
  } = {}
) {
  const exclude = new Set(
    (Array.isArray(excludePids) ? excludePids : []).map((p) => Number(p)).filter((p) => Number.isInteger(p) && p > 0)
  );
  const targets = [
    ...new Set(
      (Array.isArray(pids) ? pids : [])
        .map((p) => Number(p))
        .filter((p) => Number.isInteger(p) && p > 0 && !exclude.has(p))
    )
  ];
  if (targets.length === 0) return { attempted: [], stopped: [], stillAlive: [] };

  const pending = new Set();
  for (const pid of targets) {
    if (!isAliveImpl(pid)) continue;
    pending.add(pid);
    try {
      killImpl(pid, 'SIGTERM');
    } catch {}
  }

  const waitUntilExited = (budgetMs) => {
    const stepMs = Math.max(10, Number(pollIntervalMs) || 75);
    let waited = 0;
    while (pending.size > 0) {
      for (const pid of [...pending]) {
        if (!isAliveImpl(pid)) pending.delete(pid);
      }
      if (pending.size === 0 || waited >= budgetMs) break;
      const chunk = Math.min(stepMs, budgetMs - waited);
      sleepImpl(chunk);
      waited += chunk;
    }
  };

  waitUntilExited(Math.max(0, Number(waitMs) || 0));
  if (pending.size > 0) {
    for (const pid of [...pending]) {
      try {
        killImpl(pid, 'SIGKILL');
      } catch {}
    }
    waitUntilExited(Math.max(0, Number(forceWaitMs) || 0));
  }
  const stillAlive = [...pending];
  return { attempted: targets, stopped: targets.filter((pid) => !pending.has(pid)), stillAlive };
}

export function resolveStableNodeExecPath() {
  if (process.platform === 'darwin') {
    try {
      const realCurrent = fs.realpathSync(process.execPath);
      for (const candidate of ['/opt/homebrew/bin/node', '/usr/local/bin/node']) {
        if (fs.existsSync(candidate) && fs.realpathSync(candidate) === realCurrent) return candidate;
      }
    } catch {}
  }
  return process.execPath;
}
