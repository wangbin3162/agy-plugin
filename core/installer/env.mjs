/**
 * 环境探测与活动窗口检查。成功标准是中文词典已注入，不检查主题样式。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { SERVICE_IDS } from '../identity.mjs';
import { isAllowedOrigin, fetchTargetsFromPort, inspectJsoncRootObject } from '../shared.mjs';
import { readHostVersionAndProcesses } from './cdp-launch.mjs';

export function isNodeVersionSupported(version = process.versions.node, min = SERVICE_IDS.minNodeVersion) {
  const parse = (value) => String(value || '').split('.').map((n) => parseInt(n, 10));
  const [major, minor = 0] = parse(version);
  const [reqMajor, reqMinor = 0] = parse(min);
  if (!Number.isFinite(major) || !Number.isFinite(reqMajor)) return false;
  if (major !== reqMajor) return major > reqMajor;
  return minor >= reqMinor;
}

export function resolveCdpStatus({ runningProcesses = [], channels = {}, portFileExists = false }) {
  if (runningProcesses.length > 0) {
    const anyReadyRunning = runningProcesses.some((p) => p.hasCdpFlag || Boolean(channels[p.channel]?.portFileExists));
    return anyReadyRunning ? 'ready' : 'missing_opt_in_flag';
  }
  if (portFileExists) return 'stale_port_file';
  return 'app_not_running';
}

function checkSingleChannel(ch) {
  const home = os.homedir();
  const isInsiders = ch === 'insiders';
  const appDirName = isInsiders ? 'Antigravity - Insiders' : 'Antigravity';
  const dotDir = path.join(home, isInsiders ? '.antigravity-insiders' : '.antigravity');
  let portFile;
  let appPath = '';
  if (process.platform === 'darwin') {
    portFile = path.join(home, 'Library/Application Support', appDirName, 'DevToolsActivePort');
    appPath = isInsiders ? '/Applications/Antigravity - Insiders.app' : '/Applications/Antigravity.app';
  } else if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData/Roaming');
    portFile = path.join(appData, appDirName, 'DevToolsActivePort');
  } else {
    const xdg = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
    portFile = path.join(xdg, appDirName, 'DevToolsActivePort');
  }
  const portFileExists = fs.existsSync(portFile);
  const appExists = appPath
    ? fs.existsSync(appPath)
    : portFileExists || fs.existsSync(path.dirname(portFile)) || fs.existsSync(dotDir);
  return { channel: ch, appExists, portFile, portFileExists };
}

export async function detectEnvironment(channel = 'auto') {
  const nodeVer = process.versions.node;
  const nodeMinOk = isNodeVersionSupported(nodeVer);
  const [major, minor] = nodeVer.split('.').map((n) => parseInt(n, 10));
  const stableInfo = checkSingleChannel('stable');
  const insidersInfo = checkSingleChannel('insiders');
  const primaryChannel = channel === 'insiders' ? 'insiders' : 'stable';
  const chInfo = primaryChannel === 'insiders' ? insidersInfo : stableInfo;
  const channelsMap = { stable: stableInfo, insiders: insidersInfo };
  const hostRuntime = readHostVersionAndProcesses(channel);
  const portFileExists =
    channel === 'stable'
      ? stableInfo.portFileExists
      : channel === 'insiders'
        ? insidersInfo.portFileExists
        : hostRuntime.runningProcesses.length > 0
          ? hostRuntime.runningProcesses.some((p) => channelsMap[p.channel]?.portFileExists)
          : stableInfo.portFileExists || insidersInfo.portFileExists;
  const cdpStatus = resolveCdpStatus({
    runningProcesses: hostRuntime.runningProcesses,
    channels: channelsMap,
    portFileExists
  });
  const activeRunningChannel = hostRuntime.runningProcesses[0]?.channel || primaryChannel;
  const preferredPortFile =
    channelsMap[activeRunningChannel]?.portFile ||
    (chInfo.portFileExists ? chInfo.portFile : insidersInfo.portFileExists ? insidersInfo.portFile : chInfo.portFile);

  return {
    nodeVer,
    major,
    minor,
    nodeMinOk,
    tier: nodeMinOk
      ? `Node >= ${SERVICE_IDS.minNodeVersion}，agy-plugin 中文界面 + 上下文圆环`
      : `需要 Node >= ${SERVICE_IDS.minNodeVersion}`,
    channel,
    appExists: chInfo.appExists || insidersInfo.appExists || hostRuntime.runningProcesses.length > 0,
    appVersion: hostRuntime.appVersion,
    cdpStatus,
    launcherInstalled: false,
    autostartSupported: process.platform === 'darwin',
    runningProcesses: hostRuntime.runningProcesses,
    portFile: preferredPortFile,
    portFileExists,
    channels: channelsMap
  };
}

export function ensureArgvRemoteDebugging(channel = 'auto') {
  const home = os.homedir();
  const dirs = channel === 'insiders' ? ['.antigravity-insiders'] : channel === 'stable' ? ['.antigravity'] : ['.antigravity', '.antigravity-insiders'];
  const results = [];
  for (const dirName of dirs) {
    const defaultPort = dirName === '.antigravity-insiders' ? 9223 : 9222;
    const argvDir = path.join(home, dirName);
    const argvPath = path.join(argvDir, 'argv.json');
    if (!fs.existsSync(argvDir)) continue;
    try {
      if (!fs.existsSync(argvPath)) {
        fs.writeFileSync(argvPath, JSON.stringify({ 'remote-debugging-port': defaultPort }, null, 2) + '\n', 'utf8');
        results.push({ path: argvPath, port: defaultPort, action: 'created' });
        continue;
      }
      const raw = fs.readFileSync(argvPath, 'utf8');
      const parsedInfo = inspectJsoncRootObject(raw);
      if (parsedInfo.hasRemoteDebuggingPort) {
        results.push({ path: argvPath, action: 'already-present' });
        continue;
      }
      if (parsedInfo.openBraceIdx !== -1 && parsedInfo.closeBraceIdx > parsedInfo.openBraceIdx) {
        const afterOpen = raw.slice(parsedInfo.openBraceIdx + 1);
        const comma = parsedInfo.hasTopProps ? ',' : '';
        const trailingNl = afterOpen.startsWith('\n') || afterOpen.startsWith('\r') ? '' : '\n';
        const patched =
          raw.slice(0, parsedInfo.openBraceIdx + 1) +
          `\n\t"remote-debugging-port": ${defaultPort}${comma}${trailingNl}` +
          afterOpen;
        fs.writeFileSync(argvPath, patched, 'utf8');
        results.push({ path: argvPath, port: defaultPort, action: 'patched' });
      } else {
        results.push({ path: argvPath, action: 'skipped', error: 'root JSON object not found' });
      }
    } catch (err) {
      results.push({ path: argvPath, action: 'skipped', error: err.message });
    }
  }
  return results;
}

export async function inspectLiveWindow(portFileOrEnv, fallbackPort = 9222) {
  if (typeof WebSocket !== 'function') {
    return { reachable: false, reason: `当前 Node 没有全局 WebSocket，需要 >= ${SERVICE_IDS.minNodeVersion}` };
  }
  const candidateFiles = [];
  const candidatePorts = [];
  if (portFileOrEnv && typeof portFileOrEnv === 'object' && portFileOrEnv.channels) {
    if (portFileOrEnv.portFile) candidateFiles.push(portFileOrEnv.portFile);
    if (portFileOrEnv.channels.stable?.portFile) candidateFiles.push(portFileOrEnv.channels.stable.portFile);
    if (portFileOrEnv.channels.insiders?.portFile) candidateFiles.push(portFileOrEnv.channels.insiders.portFile);
    if (portFileOrEnv.channels.stable?.appExists !== false) candidatePorts.push(9222);
    if (portFileOrEnv.channels.insiders?.appExists) candidatePorts.push(9223);
  } else if (typeof portFileOrEnv === 'string' && portFileOrEnv) {
    candidateFiles.push(portFileOrEnv);
    if (fallbackPort > 0) candidatePorts.push(fallbackPort);
  } else if (fallbackPort > 0) {
    candidatePorts.push(fallbackPort);
  }

  let port = null;
  let targets = [];
  const triedPorts = new Set();
  for (const pf of candidateFiles) {
    if (!pf || !fs.existsSync(pf)) continue;
    const parsed = parseInt(fs.readFileSync(pf, 'utf8').trim().split(/\r?\n/)[0], 10);
    if (parsed > 0 && !triedPorts.has(parsed)) {
      triedPorts.add(parsed);
      const res = await fetchTargetsFromPort(parsed);
      if (res.length > 0) {
        port = parsed;
        targets = res;
        break;
      }
    }
  }
  if (targets.length === 0) {
    for (const fb of candidatePorts) {
      if (fb > 0 && !triedPorts.has(fb)) {
        triedPorts.add(fb);
        const fbTargets = await fetchTargetsFromPort(fb);
        if (fbTargets.length > 0) {
          port = fb;
          targets = fbTargets;
          break;
        }
      }
    }
  }
  if (!port || targets.length === 0) {
    return { reachable: false, reason: '没有 CDP 端口响应。Antigravity 需要带 --remote-debugging-port=0 启动。' };
  }

  const pages = targets.filter(
    (t) =>
      t.type === 'page' &&
      t.webSocketDebuggerUrl &&
      !String(t.url || '').startsWith('devtools://') &&
      isAllowedOrigin(t.url) &&
      !String(t.title || '').includes('Launchpad')
  );
  if (pages.length === 0) return { reachable: true, port, pages: 0, reason: '没有工作台页面' };

  const evaluatePageState = (candidate) =>
    new Promise((resolve) => {
      const ws = new WebSocket(candidate.webSocketDebuggerUrl);
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {}
        resolve(null);
      }, 2000);
      ws.addEventListener('open', () => {
        ws.send(
          JSON.stringify({
            id: 1,
            method: 'Runtime.evaluate',
            params: {
              expression: `(() => ({
                __isHost: !!(
                  (window.location && window.location.protocol === 'vscode-file:') ||
                  (window.__APP_CONFIG__ && window.__APP_CONFIG__.productName === 'antigravity') ||
                  (window.electronNative && (
                    typeof window.electronNative.setTitleBarOverlay === 'function' ||
                    typeof window.electronNative.getZoomLevel === 'function'
                  )) ||
                  (typeof document !== 'undefined' && document.querySelector &&
                    document.querySelector('link[href*="/jetbox.css"], body[data-agy-theme], body[data-newux-theme], [id="antigravity.agentSidePanelInputBox"]'))
                ),
                version: window.__agy_plugin_version || null,
                pluginActive: window.__agy_plugin_active === true,
                bodyReady: window.__ag_body_ready === true,
                dictCount: window.__ag_i18n_dict ? Object.keys(window.__ag_i18n_dict).length : 0,
                protoSafe: window.__ag_i18n_dict ? Object.getPrototypeOf(window.__ag_i18n_dict) === null : false,
                contextRingCount: Number(window.__ag_context_ring_count) || 0,
                speedBadgeCount: Number(window.__ag_context_speed_count) || 0,
                turnNavCount: Number(window.__agy_turn_nav_count) || 0,
                contextCids:
                  typeof window.__ag_context_get_cids === 'function' ? window.__ag_context_get_cids().length : 0,
                settingsMounted: Boolean(document.getElementById('agy-settings-pane')),
                settingsNavMounted: Boolean(document.getElementById('agy-settings-nav-wrap')),
                modules: window.__AGY_PLUGIN_CTX__ ? window.__AGY_PLUGIN_CTX__.modules : null
              }))()`,
              returnByValue: true
            }
          })
        );
      });
      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.id === 1) {
            clearTimeout(timer);
            ws.close();
            resolve(msg.result?.result?.value || null);
          }
        } catch {}
      });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        resolve(null);
      });
    });

  let selected = null;
  let firstHostCandidate = null;
  let firstNullCandidate = null;
  for (const candidate of pages) {
    const rawState = await evaluatePageState(candidate);
    if (rawState === null) {
      if (!firstNullCandidate) firstNullCandidate = { page: candidate, state: null };
      continue;
    }
    const isHost = rawState.__isHost === true;
    const cleanState = { ...rawState };
    delete cleanState.__isHost;
    if (isHost) {
      if (cleanState.pluginActive === true && (cleanState.dictCount || 0) > 0) {
        selected = { page: candidate, state: cleanState };
        break;
      }
      if (!firstHostCandidate) firstHostCandidate = { page: candidate, state: cleanState };
    }
  }
  if (!selected) selected = firstHostCandidate || firstNullCandidate;
  if (!selected) return { reachable: true, port, pages: 0, reason: '没有工作台页面' };
  return { reachable: true, port, targetId: selected.page.id, title: selected.page.title, state: selected.state };
}
