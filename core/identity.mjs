/**
 * agy-plugin 的部署标识。必须与 antigravity-codex-theme 的目录、LaunchAgent、日志和 pid 隔开。
 */
import os from 'node:os';
import path from 'node:path';

export const SERVICE_IDS = Object.freeze({
  productName: 'agy-plugin',
  installDirName: 'agy-plugin',
  wrapperFileName: 'agy-plugin-daemon.mjs',
  pidPrefix: 'agy-plugin-daemon-',
  macLabel: 'com.agy-plugin',
  macPlistName: 'com.agy-plugin.plist',
  macLogOut: '/tmp/agy-plugin-daemon.log',
  macLogErr: '/tmp/agy-plugin-daemon.err',
  guardFileName: 'agy-plugin-cdp-relaunch-guard.json',
  minNodeVersion: '22.13.0'
});

export function guardFilePath(tmpDir = os.tmpdir()) {
  return path.join(tmpDir, SERVICE_IDS.guardFileName);
}

export function defaultInstallDir(homeDir = os.homedir()) {
  return path.join(homeDir, '.gemini', 'antigravity', SERVICE_IDS.installDirName);
}

export function wrapperScriptPath(homeDir = os.homedir()) {
  return path.join(homeDir, '.gemini', 'antigravity', 'scripts', SERVICE_IDS.wrapperFileName);
}

export function launchAgentPlistPath(homeDir = os.homedir()) {
  return path.join(homeDir, 'Library', 'LaunchAgents', SERVICE_IDS.macPlistName);
}
