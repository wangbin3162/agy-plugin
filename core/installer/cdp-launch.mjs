/**
 * 手动 relaunch 与宿主进程探测。自动冷启动重拉在 daemon 里。
 * 不创建、不删除其它插件的启动器 App。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { CDP_RELAUNCH_GUARD_FILE, buildColdStartOpenArgs } from '../daemon/cdp-relaunch.mjs';
import { NON_HOST_CMD_RE, isPidAlive, parsePosixEtimeSeconds, sleepSync, stripUtf8Bom } from '../shared.mjs';

export function readHostVersionAndProcesses(channel = 'auto') {
  const home = os.homedir();
  const allowStable = channel !== 'insiders';
  const allowInsiders = channel !== 'stable';
  let appVersion = null;
  const runningProcesses = [];

  if (process.platform !== 'darwin') {
    return { appVersion: null, runningProcesses: [], launcherInstalled: false, autostartSupported: false };
  }

  const appCandidates =
    channel === 'insiders'
      ? ['/Applications/Antigravity - Insiders.app', path.join(home, 'Applications', 'Antigravity - Insiders.app')]
      : [
          '/Applications/Antigravity.app',
          path.join(home, 'Applications', 'Antigravity.app'),
          '/Applications/Antigravity - Insiders.app',
          path.join(home, 'Applications', 'Antigravity - Insiders.app')
        ];
  for (const appBundle of appCandidates) {
    const infoPlist = path.join(appBundle, 'Contents', 'Info.plist');
    if (!fs.existsSync(infoPlist)) continue;
    try {
      const xml = fs.readFileSync(infoPlist, 'utf8');
      const m = xml.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/);
      if (m && m[1]) {
        appVersion = m[1].trim();
        break;
      }
    } catch {}
  }

  const ps = spawnSync('ps', ['-axo', 'pid=,etime=,command='], { encoding: 'utf8', timeout: 2500 });
  if (ps.status === 0 && ps.stdout) {
    for (const line of String(ps.stdout).split(/\r?\n/)) {
      const m = line.trim().match(/^(\d+)\s+(\S+)\s+(.+)$/);
      if (!m) continue;
      const pid = parseInt(m[1], 10);
      const cmd = m[3];
      if (!pid || NON_HOST_CMD_RE.test(cmd) || /Helper(?:\s|\.|\/)/i.test(cmd)) continue;
      const appMatch = cmd.match(
        /^(\S.*?\/Antigravity(?:\s-\sInsiders)?\.app)\/Contents\/MacOS\/(Antigravity(?:\s-\sInsiders)?)(?:\s|$)/
      );
      if (!appMatch) continue;
      const ch = /Insiders/i.test(appMatch[2]) ? 'insiders' : 'stable';
      if ((ch === 'stable' && !allowStable) || (ch === 'insiders' && !allowInsiders)) continue;
      runningProcesses.push({
        pid,
        channel: ch,
        elapsedSec: parsePosixEtimeSeconds(m[2]),
        appPath: appMatch[1],
        exePath: `${appMatch[1]}/Contents/MacOS/${appMatch[2]}`,
        hasCdpFlag: /--remote-debugging-port(?:=|\s|$)/.test(cmd),
        hasUpdatedFlag: /--updated(?:\s|$)/.test(cmd)
      });
    }
  }
  return { appVersion, runningProcesses, launcherInstalled: false, autostartSupported: true };
}

export function ensureCdpLaunchers() {
  return {
    platform: process.platform,
    mode: process.platform === 'darwin' ? 'cold-start-relaunch' : 'unsupported',
    launchers: []
  };
}

export function removeCdpLaunchers() {
  return [];
}

export function hasRecentActiveConversationWal(channel = 'auto', windowSec = 15) {
  const home = os.homedir();
  const dirs =
    channel === 'insiders'
      ? [path.join(home, '.gemini', 'antigravity-insiders', 'conversations')]
      : channel === 'stable'
        ? [path.join(home, '.gemini', 'antigravity', 'conversations')]
        : [
            path.join(home, '.gemini', 'antigravity', 'conversations'),
            path.join(home, '.gemini', 'antigravity-insiders', 'conversations')
          ];
  const now = Date.now();
  const windowMs = windowSec * 1000;
  const activeFiles = [];
  for (const dir of dirs) {
    try {
      if (!fs.existsSync(dir)) continue;
      for (const name of fs.readdirSync(dir)) {
        if (!name.endsWith('.db-wal')) continue;
        const st = fs.statSync(path.join(dir, name), { throwIfNoEntry: false });
        if (st && st.size > 4096 && now - st.mtimeMs < windowMs) {
          activeFiles.push({ file: name, ageMs: Math.round(now - st.mtimeMs), bytes: st.size });
        }
      }
    } catch {}
  }
  return activeFiles;
}

function resolveLaunchTarget(channel, procsToStop) {
  if (procsToStop[0]) return procsToStop[0];
  const home = os.homedir();
  if (process.platform !== 'darwin') return null;
  const appPath =
    channel === 'insiders'
      ? ['/Applications/Antigravity - Insiders.app', path.join(home, 'Applications', 'Antigravity - Insiders.app')].find((p) =>
          fs.existsSync(p)
        )
      : ['/Applications/Antigravity.app', path.join(home, 'Applications', 'Antigravity.app')].find((p) => fs.existsSync(p));
  if (!appPath) return null;
  return { channel: channel === 'insiders' ? 'insiders' : 'stable', appPath, exePath: '' };
}

export async function relaunchAntigravityWithCdp({
  channel = 'auto',
  force = false,
  targetDir,
  detectEnvironment,
  inspectLiveWindow
}) {
  if (process.platform !== 'darwin') {
    return {
      exitCode: 1,
      payload: { ok: false, reason: 'unsupported_platform', platform: process.platform, note: '本步只支持 macOS 冷启动重拉' }
    };
  }

  if (!force) {
    const activeWals = hasRecentActiveConversationWal(channel, 15);
    if (activeWals.length > 0) {
      return {
        exitCode: 2,
        payload: {
          ok: false,
          reason: 'active_conversation_detected',
          activeWals,
          hint: '15 秒内有会话 WAL 更新。等这一轮结束，或显式传入 --force。'
        }
      };
    }
  }

  const hostBefore = readHostVersionAndProcesses(channel);
  const procsToStop = hostBefore.runningProcesses;
  const launchTarget = resolveLaunchTarget(channel, procsToStop);
  if (!launchTarget?.appPath) {
    return { exitCode: 1, payload: { ok: false, reason: 'executable_not_found' } };
  }

  try {
    const prevGuard = fs.existsSync(CDP_RELAUNCH_GUARD_FILE)
      ? JSON.parse(stripUtf8Bom(fs.readFileSync(CDP_RELAUNCH_GUARD_FILE, 'utf8')))
      : {};
    const prevHandled = Array.isArray(prevGuard.handledPids) ? prevGuard.handledPids : [];
    fs.writeFileSync(
      CDP_RELAUNCH_GUARD_FILE,
      JSON.stringify(
        {
          lastRelaunchAtMs: Date.now(),
          lastChannel: channel,
          reason: 'manual-cli-relaunch',
          handledPids: Array.from(new Set([...prevHandled.slice(-15), ...procsToStop.map((p) => p.pid)]))
        },
        null,
        2
      ) + '\n',
      'utf8'
    );
  } catch {}

  for (const proc of procsToStop) {
    if (proc.appPath) {
      spawnSync('osascript', ['-e', `tell application ${JSON.stringify(proc.appPath)} to quit`], { stdio: 'ignore', timeout: 3000 });
      for (let i = 0; i < 25 && isPidAlive(proc.pid); i++) sleepSync(100);
    }
    if (isPidAlive(proc.pid)) {
      try {
        process.kill(proc.pid, 'SIGTERM');
      } catch {}
      for (let i = 0; i < 35 && isPidAlive(proc.pid); i++) sleepSync(100);
    }
    if (isPidAlive(proc.pid)) {
      try {
        process.kill(proc.pid, 'SIGKILL');
      } catch {}
      for (let i = 0; i < 15 && isPidAlive(proc.pid); i++) sleepSync(80);
    }
  }
  sleepSync(250);
  spawnSync('/usr/bin/open', buildColdStartOpenArgs(launchTarget.appPath), { stdio: 'ignore', timeout: 5000 });

  const daemonPath = path.join(targetDir, 'core', 'daemon.mjs');
  let live = { reachable: false };
  for (let i = 0; i < 30; i++) {
    sleepSync(500);
    const curEnv = await detectEnvironment(launchTarget.channel || channel);
    const targetChInfo = curEnv.channels?.[launchTarget.channel || 'stable'];
    if (targetChInfo && !targetChInfo.portFileExists) continue;
    if (fs.existsSync(daemonPath)) {
      spawnSync(process.execPath, [daemonPath, '--once'], { stdio: 'ignore' });
    }
    live = await inspectLiveWindow(curEnv);
    if (live.reachable && live.state?.pluginActive) break;
  }

  const ok = Boolean(live.reachable && live.state?.pluginActive && (live.state?.dictCount || 0) > 0);
  return {
    exitCode: ok ? 0 : 1,
    payload: {
      ok,
      stoppedPids: procsToStop.map((p) => p.pid),
      version: live.state?.version || null,
      pluginActive: Boolean(live.state?.pluginActive),
      dictCount: live.state?.dictCount || 0,
      live
    }
  };
}
