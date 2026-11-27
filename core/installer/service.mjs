/**
 * macOS LaunchAgent 注册。只操作 com.agy-plugin，不 bootout、不删除其它插件的服务。
 * Windows / Linux 自启本步不实现。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SERVICE_IDS, launchAgentPlistPath } from '../identity.mjs';
import {
  findRunningDaemonPids,
  getDaemonPidCandidateDirs,
  inspectDaemonPidStatus,
  isPidAlive,
  resolveStableNodeExecPath,
  terminateDaemonPids
} from '../shared.mjs';

export { SERVICE_IDS };

function xmlEscape(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function buildDarwinPlist({ nodeExecPath, wrapperDaemon, label = SERVICE_IDS.macLabel } = {}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>${xmlEscape(label)}</string>
    <key>ProgramArguments</key>
    <array>
        <string>${xmlEscape(nodeExecPath)}</string>
        <string>${xmlEscape(wrapperDaemon)}</string>
    </array>
    <key>EnvironmentVariables</key>
    <dict>
        <key>PATH</key>
        <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>AbandonProcessGroup</key>
    <true/>
    <key>ThrottleInterval</key>
    <integer>2</integer>
    <key>StandardOutPath</key>
    <string>${xmlEscape(SERVICE_IDS.macLogOut)}</string>
    <key>StandardErrorPath</key>
    <string>${xmlEscape(SERVICE_IDS.macLogErr)}</string>
</dict>
</plist>
`;
}

export function isRunningInsideManagedService(env = process.env) {
  return String(env?.XPC_SERVICE_NAME || '').trim() === SERVICE_IDS.macLabel;
}

function bootoutMacLabel(uid, label) {
  const res = spawnSync('launchctl', ['bootout', `gui/${uid}/${label}`], { stdio: 'ignore' });
  return !res.error && res.status === 0;
}

export function stopRunningDaemonProcesses({
  platform = process.platform,
  pidDirs = getDaemonPidCandidateDirs({ platform }),
  excludePids = [process.pid],
  findRunningDaemonPidsImpl = findRunningDaemonPids,
  inspectDaemonPidStatusImpl = inspectDaemonPidStatus,
  terminateDaemonPidsImpl = terminateDaemonPids,
  isPidAliveImpl = isPidAlive
} = {}) {
  const excludeSet = new Set(
    (Array.isArray(excludePids) ? excludePids : []).map((p) => Number(p)).filter((p) => Number.isInteger(p) && p > 0)
  );
  const pidEntries = [];
  for (const dir of Array.isArray(pidDirs) ? pidDirs : []) {
    try {
      if (!dir || !fs.existsSync(dir)) continue;
      for (const name of fs.readdirSync(dir)) {
        if (!name.startsWith(SERVICE_IDS.pidPrefix) || !name.endsWith('.pid')) continue;
        const pidPath = path.join(dir, name);
        let pid = NaN;
        try {
          pid = parseInt(fs.readFileSync(pidPath, 'utf8').trim(), 10);
        } catch {}
        pidEntries.push({ pidPath, pid });
      }
    } catch {}
  }

  const targetPids = new Set();
  try {
    for (const pid of findRunningDaemonPidsImpl({ platform, excludePids: [...excludeSet] })) {
      if (Number.isInteger(pid) && pid > 0 && !excludeSet.has(pid)) targetPids.add(pid);
    }
  } catch {}

  const pidStatusByPid = new Map();
  for (const entry of pidEntries) {
    const pid = entry.pid;
    if (!Number.isInteger(pid) || pid <= 0 || excludeSet.has(pid)) continue;
    if (targetPids.has(pid)) {
      pidStatusByPid.set(pid, 'daemon');
      continue;
    }
    let status = 'unknown';
    try {
      status = inspectDaemonPidStatusImpl(pid, [], {
        platform,
        excludePids: [...excludeSet],
        isAliveImpl: isPidAliveImpl
      });
    } catch {
      status = 'unknown';
    }
    pidStatusByPid.set(pid, status);
    if (status === 'daemon') targetPids.add(pid);
  }

  const confirmed = [];
  for (const pid of targetPids) {
    const known = pidStatusByPid.get(pid);
    if (known === 'daemon') {
      confirmed.push(pid);
      continue;
    }
    let status = 'unknown';
    try {
      status = inspectDaemonPidStatusImpl(pid, [], {
        platform,
        excludePids: [...excludeSet],
        isAliveImpl: isPidAliveImpl
      });
    } catch {
      status = 'unknown';
    }
    if (status === 'daemon') confirmed.push(pid);
  }

  const termRes = terminateDaemonPidsImpl(confirmed, {
    excludePids: [...excludeSet],
    isAliveImpl: isPidAliveImpl
  });
  const stillAlive = new Set(termRes?.stillAlive || []);

  for (const { pidPath, pid } of pidEntries) {
    if (excludeSet.has(pid)) continue;
    const status = pidStatusByPid.get(pid);
    const isCorrupt = !Number.isInteger(pid) || pid <= 0;
    const removable =
      isCorrupt ||
      status === 'dead' ||
      status === 'other' ||
      (!stillAlive.has(pid) && !isPidAliveImpl(pid));
    if (removable) {
      try {
        fs.unlinkSync(pidPath);
      } catch {}
    }
  }
  return Array.isArray(termRes?.stopped) ? termRes.stopped : [];
}

export function registerSystemService(targetDir, wrapperDaemon, { fromManagedService = isRunningInsideManagedService() } = {}) {
  if (process.platform !== 'darwin') {
    return {
      platform: process.platform,
      supported: false,
      mechanism: 'unsupported',
      serviceFile: null,
      runningNow: false,
      note: '本步只实现 macOS LaunchAgent 自启'
    };
  }

  const home = os.homedir();
  const nodeExecPath = resolveStableNodeExecPath();
  const launchAgentsDir = path.join(home, 'Library', 'LaunchAgents');
  fs.mkdirSync(launchAgentsDir, { recursive: true });
  const activePlist = launchAgentPlistPath(home);
  const label = SERVICE_IDS.macLabel;
  fs.writeFileSync(activePlist, buildDarwinPlist({ nodeExecPath, wrapperDaemon, label }), 'utf8');

  const uid = process.getuid ? process.getuid() : 501;
  if (!fromManagedService) {
    bootoutMacLabel(uid, label);
    stopRunningDaemonProcesses();
  }

  let bootstrapped = false;
  let bootstrapError = '';
  const boot = spawnSync('launchctl', ['bootstrap', `gui/${uid}`, activePlist], { encoding: 'utf8' });
  if (!boot.error && boot.status === 0) {
    bootstrapped = true;
  } else {
    const load = spawnSync('launchctl', ['load', '-w', activePlist], { encoding: 'utf8' });
    bootstrapped = !load.error && load.status === 0;
    bootstrapError = String(boot.stderr || boot.error?.message || load.stderr || load.error?.message || '').trim();
  }

  let restartedInPlace = false;
  if (fromManagedService) {
    const kick = spawnSync('launchctl', ['kickstart', '-k', `gui/${uid}/${label}`], { stdio: 'ignore' });
    restartedInPlace = !kick.error && kick.status === 0;
  } else if (bootstrapped) {
    spawnSync('launchctl', ['kickstart', '-k', `gui/${uid}/${label}`], { stdio: 'ignore' });
  }

  return {
    platform: 'darwin',
    supported: true,
    mechanism: 'launchd',
    serviceFile: activePlist,
    label,
    nodeExecPath,
    targetDir,
    bootstrapped,
    bootstrapError: bootstrapped ? '' : bootstrapError,
    restartedInPlace,
    runningNow: Boolean(bootstrapped || restartedInPlace)
  };
}

export function restartSystemService(_targetDir, _realDaemon, wrapperDaemon) {
  return registerSystemService(_targetDir, wrapperDaemon, { fromManagedService: false });
}

export function uninstallSystemService(targetDir) {
  if (process.platform === 'darwin') {
    const uid = process.getuid ? process.getuid() : 501;
    bootoutMacLabel(uid, SERVICE_IDS.macLabel);
    const plistFile = launchAgentPlistPath();
    try {
      if (fs.existsSync(plistFile)) fs.unlinkSync(plistFile);
    } catch {}
  }
  const wrapper = path.join(os.homedir(), '.gemini', 'antigravity', 'scripts', SERVICE_IDS.wrapperFileName);
  try {
    if (fs.existsSync(wrapper)) fs.unlinkSync(wrapper);
  } catch {}
  stopRunningDaemonProcesses();
  return { platform: process.platform, targetDir, removedLabel: SERVICE_IDS.macLabel };
}
