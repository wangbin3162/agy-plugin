/**
 * 冷启动 CDP 重拉。只在进程还没带 --remote-debugging-port、且年龄不超过冷启动窗口时，
 * 才 SIGTERM 后用 open -a … --args --remote-debugging-port=0 重拉。
 * 超过窗口、正在写会话 WAL、或冷却中的活跃会话一律豁免。
 * 本步只在 macOS 上执行重拉。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { guardFilePath } from '../identity.mjs';
import {
  NON_HOST_CMD_RE,
  isPidAlive,
  parsePosixEtimeSeconds,
  readPortFromFile,
  sleepSync,
  stripUtf8Bom
} from '../shared.mjs';

export const CDP_RELAUNCH_GUARD_FILE = guardFilePath();

export function buildColdStartOpenArgs(appPath) {
  return ['-a', appPath, '--args', '--remote-debugging-port=0'];
}

function readJsonGuardSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return {};
    return JSON.parse(stripUtf8Bom(fs.readFileSync(filePath, 'utf8')));
  } catch {
    return {};
  }
}

export function evaluateColdStartDecision({
  proc,
  hasActivePort = false,
  hasActiveWal = false,
  guard = {},
  nowMs = Date.now(),
  isIgnored = false
}) {
  if (!proc || proc.hasCdpFlag || isIgnored || hasActivePort) {
    return { action: 'skip', reason: 'already-ready-or-ignored' };
  }
  const maxWindowSec = proc.hasUpdatedFlag ? 25 : 12;
  if (!Number.isFinite(proc.elapsedSec) || proc.elapsedSec > maxWindowSec) {
    return { action: 'exempt', reason: 'uptime-exceeded', maxWindowSec };
  }
  if (hasActiveWal) return { action: 'exempt', reason: 'active-wal-write' };
  const handledPids = Array.isArray(guard.handledPids) ? guard.handledPids.map((n) => Number(n)).filter(Boolean) : [];
  const lastAt = Number(guard.lastRelaunchAtMs) || 0;
  const lastAttachedAt = Number(guard.lastAttachedAtMs) || 0;
  const prevRelaunchSucceeded = lastAt > 0 && lastAttachedAt >= lastAt;
  const cooldownMs = prevRelaunchSucceeded ? 3000 : 60000;
  if (handledPids.includes(proc.pid) || (lastAt > 0 && nowMs - lastAt < cooldownMs)) {
    return { action: 'exempt', reason: 'cooldown-active', deltaMs: nowMs - lastAt, cooldownMs };
  }
  return { action: 'relaunch', reason: proc.hasUpdatedFlag ? 'cold-start-post-update' : 'cold-start-unflagged' };
}

export function isActiveWalForProcess(
  conversationsDir,
  { windowSec = 15, procElapsedSec = Infinity, nowMs = Date.now() } = {}
) {
  if (!conversationsDir) return false;
  if (Number.isFinite(procElapsedSec) && procElapsedSec < 4) return false;
  const windowMs = windowSec * 1000;
  const procStartMs = Number.isFinite(procElapsedSec) ? nowMs - procElapsedSec * 1000 : 0;
  try {
    if (!fs.existsSync(conversationsDir)) return false;
    for (const name of fs.readdirSync(conversationsDir)) {
      if (!name.endsWith('.db-wal')) continue;
      const st = fs.statSync(path.join(conversationsDir, name), { throwIfNoEntry: false });
      if (!st || st.size <= 4096 || nowMs - st.mtimeMs >= windowMs) continue;
      if (procStartMs > 0 && st.mtimeMs <= procStartMs + 2500) continue;
      return true;
    }
  } catch {}
  return false;
}

export function createCdpRelaunchController() {
  const ignoredUnflaggedHostPids = new Set();
  const exemptedHostPidByChannel = new Map();
  let isCdpRelaunching = false;

  function pruneStalePids() {
    for (const pid of Array.from(ignoredUnflaggedHostPids)) {
      if (!isPidAlive(pid)) ignoredUnflaggedHostPids.delete(pid);
    }
    for (const [ch, pid] of Array.from(exemptedHostPidByChannel.entries())) {
      if (!isPidAlive(pid)) exemptedHostPidByChannel.delete(ch);
    }
  }

  function probeRunningHostProcesses(channelMode = 'auto') {
    if (process.platform !== 'darwin') return [];
    const allowStable = channelMode !== 'insiders';
    const allowInsiders = channelMode !== 'stable';
    const res = spawnSync('ps', ['-axo', 'pid=,etime=,command='], { encoding: 'utf8', timeout: 2500 });
    if (res.status !== 0 || !res.stdout) return [];
    const found = [];
    for (const line of String(res.stdout).split(/\r?\n/)) {
      const m = line.trim().match(/^(\d+)\s+(\S+)\s+(.+)$/);
      if (!m) continue;
      const pid = parseInt(m[1], 10);
      const cmd = m[3];
      if (!pid || NON_HOST_CMD_RE.test(cmd) || /Helper(?:\s|\.|\/)/i.test(cmd)) continue;
      const appMatch = cmd.match(
        /^(\S.*?\/Antigravity(?:\s-\sInsiders)?\.app)\/Contents\/MacOS\/(Antigravity(?:\s-\sInsiders)?)(?:\s|$)/
      );
      if (!appMatch) continue;
      const appPath = appMatch[1];
      const binName = appMatch[2];
      const ch = /Insiders/i.test(binName) ? 'insiders' : 'stable';
      if ((ch === 'stable' && !allowStable) || (ch === 'insiders' && !allowInsiders)) continue;
      found.push({
        pid,
        channel: ch,
        elapsedSec: parsePosixEtimeSeconds(m[2]),
        appPath,
        exePath: `${appPath}/Contents/MacOS/${binName}`,
        cmd,
        hasCdpFlag: /--remote-debugging-port(?:=|\s|$)/.test(cmd),
        hasUpdatedFlag: /--updated(?:\s|$)/.test(cmd)
      });
    }
    return found;
  }

  function markCdpAttached(channel = 'stable') {
    try {
      const guard = readJsonGuardSafe(CDP_RELAUNCH_GUARD_FILE);
      const lastRelaunchAtMs = Number(guard.lastRelaunchAtMs) || 0;
      const lastAttachedAtMs = Number(guard.lastAttachedAtMs) || 0;
      if (lastRelaunchAtMs > 0 && lastAttachedAtMs < lastRelaunchAtMs) {
        const nextGuard = Object.assign({}, guard, { lastAttachedAtMs: Date.now(), lastAttachedChannel: channel });
        fs.writeFileSync(CDP_RELAUNCH_GUARD_FILE, `${JSON.stringify(nextGuard, null, 2)}\n`, 'utf8');
      }
    } catch {}
  }

  function maybeAutoRelaunchColdStartWithoutCdp({
    activeConfig,
    safeMode = false,
    runOnce = false,
    rootDir = '',
    reachableChannels = null
  }) {
    if (process.platform !== 'darwin') return false;
    if (safeMode || runOnce || isCdpRelaunching || !activeConfig?.enabled || activeConfig?.modules?.cdpAutoRelaunch === false) {
      return false;
    }

    pruneStalePids();
    const hostProcs = probeRunningHostProcesses(activeConfig.channel);
    if (hostProcs.length === 0) return false;

    for (const proc of hostProcs) {
      const ep = (activeConfig.endpoints || []).find((e) => e.channel === proc.channel) || activeConfig.endpoints?.[0];
      const hasActivePort =
        reachableChannels instanceof Set ? reachableChannels.has(proc.channel) : Boolean(ep && readPortFromFile(ep.portFile));
      const hasActiveWal =
        !hasActivePort &&
        isActiveWalForProcess(ep?.conversationsDir, { windowSec: 15, procElapsedSec: proc.elapsedSec });
      const guard = readJsonGuardSafe(CDP_RELAUNCH_GUARD_FILE);
      const decision = evaluateColdStartDecision({
        proc,
        hasActivePort,
        hasActiveWal,
        guard,
        isIgnored: ignoredUnflaggedHostPids.has(proc.pid)
      });

      if (decision.action === 'skip') continue;
      if (decision.action === 'exempt') {
        ignoredUnflaggedHostPids.add(proc.pid);
        exemptedHostPidByChannel.set(proc.channel, proc.pid);
        const cliHint = rootDir ? path.join(rootDir, 'install.mjs') : 'install.mjs';
        if (decision.reason === 'uptime-exceeded') {
          console.log(
            `[agy-plugin] Antigravity 已运行 ${proc.elapsedSec}s 且没有 --remote-debugging-port（${proc.channel}, PID ${proc.pid}）。超过冷启动窗口，不杀进程。空闲时再执行 node ${cliHint} relaunch。`
          );
        } else if (decision.reason === 'active-wal-write') {
          console.log(`[agy-plugin] 跳过冷启动重拉 PID ${proc.pid}：15 秒内有会话 WAL 写入。`);
        } else if (decision.reason === 'cooldown-active') {
          console.log(`[agy-plugin] 跳过冷启动重拉 PID ${proc.pid}：冷却中。`);
        }
        continue;
      }

      isCdpRelaunching = true;
      try {
        ignoredUnflaggedHostPids.add(proc.pid);
        const handledPids = Array.isArray(guard.handledPids) ? guard.handledPids.map((n) => Number(n)).filter(Boolean) : [];
        const nextGuard = {
          lastRelaunchAtMs: Date.now(),
          lastChannel: proc.channel,
          lastOldPid: proc.pid,
          reason: decision.reason,
          handledPids: Array.from(new Set([...handledPids.slice(-15), proc.pid]))
        };
        try {
          fs.writeFileSync(CDP_RELAUNCH_GUARD_FILE, `${JSON.stringify(nextGuard, null, 2)}\n`, 'utf8');
        } catch {}

        try {
          process.kill(proc.pid, 'SIGTERM');
        } catch {}
        for (let i = 0; i < 55; i++) {
          if (!isPidAlive(proc.pid)) break;
          sleepSync(80);
        }
        if (isPidAlive(proc.pid)) {
          try {
            process.kill(proc.pid, 'SIGKILL');
          } catch {}
          for (let i = 0; i < 15 && isPidAlive(proc.pid); i++) sleepSync(60);
        }
        sleepSync(180);
        if (proc.appPath) {
          spawnSync('/usr/bin/open', buildColdStartOpenArgs(proc.appPath), { stdio: 'ignore', timeout: 5000 });
        }
        console.log(
          `[agy-plugin] 冷启动重拉 Antigravity（${proc.channel}, 旧 PID ${proc.pid}, 年龄 ${proc.elapsedSec}s），参数 --remote-debugging-port=0。`
        );
        return true;
      } catch (err) {
        console.error(`[agy-plugin] 冷启动重拉失败 PID ${proc.pid}:`, err?.message || err);
      } finally {
        isCdpRelaunching = false;
      }
    }
    return false;
  }

  return { maybeAutoRelaunchColdStartWithoutCdp, markCdpAttached };
}
