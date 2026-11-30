/**
 * CDP 发现、宿主页确认、脚本注入与单实例锁。
 * 注入中文界面脚本，并推送上下文用量。文件定位只打开本机已存在的路径，不挂额度或主题。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { SERVICE_IDS } from '../identity.mjs';
import {
  fetchTargetsFromPort,
  findRunningDaemonPids,
  getDaemonPidCandidateDirs,
  isAllowedOrigin as sharedIsAllowedOrigin,
  isConfirmedDaemonPid,
  isPidAlive,
  readPortFromFile,
  terminateDaemonPids
} from '../shared.mjs';
import { ROOT_DIR } from './paths.mjs';
import { createCdpRelaunchController } from './cdp-relaunch.mjs';
import { scanUserInstalledFonts } from './fonts.mjs';
import { checkForUpdates, applyPluginUpdate } from './updater.mjs';
import { revealRequested, locateRequested } from './file-actions.mjs';

export const SKIPPED_TARGET_BACKOFF_MS = Object.freeze([4000, 10000, 25000]);
export const SKIPPED_TARGET_MAX_RETRIES = SKIPPED_TARGET_BACKOFF_MS.length;

function getTargetOriginKey(urlStr) {
  try {
    const u = new URL(String(urlStr || ''));
    return `${u.protocol}//${u.host}`;
  } catch {
    return String(urlStr || '').slice(0, 64);
  }
}

export function getNextSkippedTargetEntry(prevEntry, { origin, nowMs = Date.now(), timedOut = false } = {}) {
  const sameOrigin = Boolean(prevEntry && prevEntry.origin === origin);
  if (timedOut) {
    const prevTimeouts = sameOrigin ? Number(prevEntry.timeoutCount || 0) : 0;
    return {
      origin,
      atMs: nowMs,
      nextRetryAtMs: nowMs + (prevTimeouts < 3 ? 3000 : 12000),
      attempts: sameOrigin ? Number(prevEntry.attempts || 0) : 0,
      timeoutCount: prevTimeouts + 1,
      exhausted: false
    };
  }
  const attempts = (sameOrigin ? Number(prevEntry.attempts || 0) : 0) + 1;
  if (attempts > SKIPPED_TARGET_MAX_RETRIES) {
    return { origin, atMs: nowMs, nextRetryAtMs: Number.POSITIVE_INFINITY, attempts, timeoutCount: 0, exhausted: true };
  }
  return {
    origin,
    atMs: nowMs,
    nextRetryAtMs: nowMs + SKIPPED_TARGET_BACKOFF_MS[attempts - 1],
    attempts,
    timeoutCount: 0,
    exhausted: false
  };
}

export function isSkippedTargetCoolingDown(entry, currentOrigin, nowMs = Date.now()) {
  if (!entry || entry.origin !== currentOrigin) return false;
  if (entry.exhausted) return true;
  return nowMs < Number(entry.nextRetryAtMs || 0);
}

export function trimLogFileIfOversized(filePath, maxBytes = 256 * 1024, keepBytes = 64 * 1024) {
  try {
    const st = fs.statSync(filePath, { throwIfNoEntry: false });
    if (!st || !st.isFile() || st.size <= maxBytes) return false;
    const readLen = Math.min(keepBytes, st.size);
    const fd = fs.openSync(filePath, 'r');
    let tail;
    try {
      const buf = Buffer.allocUnsafe(readLen);
      fs.readSync(fd, buf, 0, readLen, st.size - readLen);
      const nlIdx = buf.indexOf(0x0a);
      tail = nlIdx !== -1 && nlIdx + 1 < buf.length ? buf.subarray(nlIdx + 1) : buf;
    } finally {
      fs.closeSync(fd);
    }
    const header = Buffer.from(`[agy-plugin] 日志已截断 ${new Date().toISOString()}（保留 ${tail.length}B）\n`, 'utf8');
    fs.writeFileSync(filePath, Buffer.concat([header, tail]));
    return true;
  } catch {
    return false;
  }
}

export function trimDaemonLogsIfNeeded(runOnce = false) {
  if (runOnce || process.platform !== 'darwin') return;
  trimLogFileIfOversized(SERVICE_IDS.macLogOut);
  trimLogFileIfOversized(SERVICE_IDS.macLogErr);
}

export function acquireDaemonPidLock(cliChannel = null, runOnce = false, onShutdown = null, options = {}) {
  const {
    platform = process.platform,
    pidDir = os.tmpdir(),
    pidDirs = null,
    selfPid = process.pid,
    registerSignals = true,
    findRunningDaemonPidsImpl = findRunningDaemonPids,
    isConfirmedDaemonPidImpl = isConfirmedDaemonPid,
    terminateDaemonPidsImpl = terminateDaemonPids,
    isPidAliveImpl = isPidAlive
  } = options || {};

  if (runOnce) {
    return { pidFile: null, ownerPid: selfPid, isOwner: () => true, getOwnerPid: () => selfPid, release: () => {} };
  }

  const pidKey = cliChannel || 'default';
  const pidFile = path.join(pidDir, `${SERVICE_IDS.pidPrefix}${pidKey}.pid`);
  const scanDirs = Array.isArray(pidDirs) ? pidDirs : getDaemonPidCandidateDirs({ tmpDir: pidDir });
  const confirmOpts = { platform, excludePids: [selfPid], isAliveImpl: isPidAliveImpl };

  try {
    const oldPids = new Set();
    for (const dir of scanDirs) {
      try {
        if (!dir || !fs.existsSync(dir)) continue;
        for (const name of fs.readdirSync(dir)) {
          if (!name.startsWith(SERVICE_IDS.pidPrefix) || !name.endsWith('.pid')) continue;
          const candidatePath = path.join(dir, name);
          const oldPid = parseInt(fs.readFileSync(candidatePath, 'utf8').trim(), 10);
          if (!Number.isInteger(oldPid) || oldPid <= 0 || oldPid === selfPid) {
            if (!Number.isInteger(oldPid) || oldPid <= 0) {
              try {
                fs.unlinkSync(candidatePath);
              } catch {}
            }
            continue;
          }
          if (!isPidAliveImpl(oldPid)) {
            try {
              fs.unlinkSync(candidatePath);
            } catch {}
            continue;
          }
          if (isConfirmedDaemonPidImpl(oldPid, [], confirmOpts)) oldPids.add(oldPid);
        }
      } catch {}
    }

    if (!cliChannel) {
      try {
        for (const pid of findRunningDaemonPidsImpl({ platform, excludePids: [selfPid] })) {
          if (Number.isInteger(pid) && pid > 0 && pid !== selfPid && isConfirmedDaemonPidImpl(pid, [], confirmOpts)) {
            oldPids.add(pid);
          }
        }
      } catch {}
    }

    if (oldPids.size > 0) {
      const termRes = terminateDaemonPidsImpl([...oldPids], { excludePids: [selfPid], isAliveImpl: isPidAliveImpl });
      if (termRes?.stopped?.length > 0) console.log(`[agy-plugin] 已停止旧 daemon: ${termRes.stopped.join(', ')}`);
      if (termRes?.stillAlive?.length > 0) console.warn(`[agy-plugin] 旧 daemon 仍在: ${termRes.stillAlive.join(', ')}`);
    }
    fs.mkdirSync(path.dirname(pidFile), { recursive: true });
    fs.writeFileSync(pidFile, String(selfPid), 'utf8');
  } catch {}

  let shutdownRan = false;
  const runShutdown = () => {
    if (!shutdownRan) {
      shutdownRan = true;
      if (typeof onShutdown === 'function') {
        try {
          onShutdown();
        } catch {}
      }
    }
    try {
      if (fs.existsSync(pidFile) && fs.readFileSync(pidFile, 'utf8').trim() === String(selfPid)) fs.unlinkSync(pidFile);
    } catch {}
  };
  if (registerSignals) {
    process.on('exit', runShutdown);
    process.on('SIGINT', () => {
      runShutdown();
      process.exit(0);
    });
    process.on('SIGTERM', () => {
      runShutdown();
      process.exit(0);
    });
  }

  const getOwnerPid = () => {
    try {
      if (!fs.existsSync(pidFile)) return selfPid;
      const parsed = parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
      return Number.isInteger(parsed) && parsed > 0 ? parsed : selfPid;
    } catch {
      return selfPid;
    }
  };
  const isOwner = () => {
    const holderPid = getOwnerPid();
    if (holderPid === selfPid) return true;
    if (isPidAliveImpl(holderPid)) return false;
    try {
      fs.writeFileSync(pidFile, String(selfPid), 'utf8');
    } catch {}
    return true;
  };
  return { pidFile, ownerPid: selfPid, isOwner, getOwnerPid, release: runShutdown };
}

const HOST_PROBE = `(() => {
  const loc = window.location;
  return Boolean(
    (loc && loc.protocol === 'vscode-file:') ||
    (window.__APP_CONFIG__ && window.__APP_CONFIG__.productName === 'antigravity') ||
    (window.electronNative && (
      typeof window.electronNative.setTitleBarOverlay === 'function' ||
      typeof window.electronNative.getZoomLevel === 'function'
    )) ||
    (typeof document !== 'undefined' && document.querySelector &&
      document.querySelector('link[href*="/jetbox.css"], body[data-agy-theme], body[data-newux-theme], [id="antigravity.agentSidePanelInputBox"]'))
  );
})()`;

export function createCdpManager({
  bundleCtrl,
  contextReader = null,
  runOnce = false,
  safeMode = false,
  pidLock = null,
  getPidLock = null,
  onSuperseded = null,
  onFastWatch = null
}) {
  const attachedTargets = new Map();
  const fallbackBackoffUntil = new Map();
  const skippedNonHostTargets = new Map();
  const cdpRelaunchCtrl = createCdpRelaunchController();
  let isSyncing = false;
  let superseded = false;
  let syncTickCount = 0;
  let lastTargetDiscoveryMs = 0;
  let hadAttachedTarget = false;
  let fastWatchUntilMs = 0;
  const TARGET_DISCOVERY_INTERVAL_MS = 12500;
  const FAST_WATCH_INTERVAL_MS = 650;
  const NORMAL_SYNC_INTERVAL_MS = 2500;

  function triggerFastWatch(durationMs = 30000) {
    fastWatchUntilMs = Math.max(fastWatchUntilMs, Date.now() + durationMs);
    if (typeof onFastWatch === 'function') {
      try {
        onFastWatch(FAST_WATCH_INTERVAL_MS);
      } catch {}
    }
  }

  function checkLockOwnership() {
    if (superseded) return false;
    const activeLock = typeof getPidLock === 'function' ? getPidLock() : pidLock;
    if (runOnce || !activeLock || typeof activeLock.isOwner !== 'function') return true;
    if (activeLock.isOwner()) return true;
    superseded = true;
    const newerPid = typeof activeLock.getOwnerPid === 'function' ? activeLock.getOwnerPid() : null;
    console.log(`[agy-plugin] 已被更新的 daemon 替换${newerPid ? ` (PID ${newerPid})` : ''}，退出。`);
    closeAll();
    if (typeof onSuperseded === 'function') onSuperseded(newerPid);
    else process.exit(0);
    return false;
  }

  function attachTarget(target, endpoint) {
    const wsUrl = target.webSocketDebuggerUrl;
    if (!wsUrl || typeof WebSocket !== 'function') return Promise.resolve(false);
    return new Promise((resolveAttach) => {
      let settled = false;
      const finishAttach = (ok) => {
        if (!settled) {
          settled = true;
          resolveAttach(ok);
        }
      };
      const attachTimeout = setTimeout(() => finishAttach(false), 3000);
      try {
        const ws = new WebSocket(wsUrl);
        let msgId = 1;
        let evalScriptId = null;
        let hostConfirmed = false;
        let currentTargetUrl = target.url || '';
        const pendingCallbacks = new Map();

        const send = (method, params = {}) =>
          new Promise((resolve) => {
            if (ws.readyState !== WebSocket.OPEN) return resolve(null);
            const id = msgId++;
            const timer = setTimeout(() => {
              pendingCallbacks.delete(id);
              resolve(null);
            }, 2500);
            pendingCallbacks.set(id, (msg) => {
              clearTimeout(timer);
              resolve(msg);
            });
            ws.send(JSON.stringify({ id, method, params }));
          });

        const buildEffectiveScript = () => bundleCtrl.getState().cachedInjectScript;

        const verifyHostTarget = async () => {
          const probe = await send('Runtime.evaluate', { expression: HOST_PROBE, returnByValue: true });
          if (!probe) return { isHost: false, timedOut: true };
          return { isHost: probe?.result?.result?.value === true, timedOut: false };
        };

        const updateNewDocScript = async () => {
          if (!hostConfirmed) return;
          const { activeConfig } = bundleCtrl.getState();
          if (evalScriptId) {
            await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: evalScriptId });
            evalScriptId = null;
          }
          if (activeConfig.enabled) {
            const addRes = await send('Page.addScriptToEvaluateOnNewDocument', { source: buildEffectiveScript() });
            if (addRes?.result?.identifier) evalScriptId = addRes.result.identifier;
          }
        };

        const inject = async () => {
          if (!hostConfirmed || !checkLockOwnership()) return false;
          const { cachedPatchVersion } = bundleCtrl.getState();
          const res = await send('Runtime.evaluate', { expression: buildEffectiveScript(), returnByValue: true });
          if (res?.error || res?.result?.exceptionDetails) {
            console.error(
              `[agy-plugin] 注入失败 ${target.id}:`,
              res?.error?.message || res?.result?.exceptionDetails?.text || res?.error || res?.result?.exceptionDetails
            );
            return false;
          }
          console.log(`[agy-plugin] 已注入 ${cachedPatchVersion} -> ${target.id} [${endpoint.channel}]`);
          return true;
        };

        const pushedContext = new Map();
        const parseCidList = (raw) => {
          const out = [];
          const pushId = (val) => {
            const s = String(val || '').trim();
            if (/^[0-9a-f-]{36}$/i.test(s) && !out.includes(s)) out.push(s);
          };
          if (Array.isArray(raw)) {
            for (const item of raw) pushId(item);
          } else {
            try {
              const parsed = JSON.parse(String(raw || '[]'));
              if (Array.isArray(parsed)) for (const item of parsed) pushId(item);
            } catch {}
          }
          return out.slice(0, 6);
        };

        let contextSyncing = false;
        const syncContextForSession = async (force = false) => {
          if (!contextReader || !hostConfirmed || !checkLockOwnership()) return;
          const { activeConfig } = bundleCtrl.getState();
          if (!activeConfig.enabled || !activeConfig.modules.contextUsage) return;
          if (contextSyncing) return;
          contextSyncing = true;
          try {
            const evalRes = await send('Runtime.evaluate', {
              expression: `(function () {
                try {
                  var cids = typeof window.__ag_context_get_cids === 'function' ? window.__ag_context_get_cids() : [];
                  var home = !!document.querySelector('[data-testid="home-greeting"], [data-testid="home-splash-content"]');
                  return JSON.stringify({ cids: Array.isArray(cids) ? cids : [], home: home });
                } catch (e) {
                  return '';
                }
              })()`,
              returnByValue: true
            });
            let cids = [];
            let isHome = false;
            try {
              const parsed = JSON.parse(String(evalRes?.result?.result?.value || ''));
              cids = parseCidList(parsed.cids);
              isHome = parsed.home === true;
            } catch {}

            if (cids.length === 0 && !isHome) {
              const latest = contextReader.findLatestConversation(endpoint.conversationsDir, {
                maxAgeMs: 10 * 60 * 1000
              });
              if (latest && latest.cid) cids = [latest.cid];
            }
            if (cids.length === 0) return;

            const payloads = [];
            for (const cid of cids) {
              const payload = contextReader.readContextUsage(cid, endpoint.conversationsDir);
              if (payload && payload.hasData) payloads.push(payload);
            }
            if (payloads.length === 0) return;

            const sig = JSON.stringify(
              payloads.map((p) => [
                p.cid,
                p.ctx,
                p.limit,
                p.pct,
                p.pctExact,
                p.model,
                p.inputTokens,
                p.cacheReadTokens,
                p.compactions,
                (p.categories || []).map((category) => [category.key, category.tokens]),
                p.updatedAt
              ])
            );
            if (!force && pushedContext.get('last') === sig) return;
            const res = await send('Runtime.evaluate', {
              expression: `window.__ag_context_apply && window.__ag_context_apply(${JSON.stringify(payloads)})`,
              returnByValue: true
            });
            if (!res?.error && !res?.result?.exceptionDetails) pushedContext.set('last', sig);
          } catch {
          } finally {
            contextSyncing = false;
          }
        };

        const checkAndInject = async () => {
          if (!hostConfirmed || !checkLockOwnership()) return;
          try {
            const { activeConfig, cachedPatchVersion } = bundleCtrl.getState();
            const checkRes = await send('Runtime.evaluate', {
              expression:
                'window.__agy_plugin_version === ' +
                JSON.stringify(cachedPatchVersion) +
                ' && (' +
                JSON.stringify(!activeConfig.enabled) +
                ' || window.__ag_body_ready === true)',
              returnByValue: true
            });
            if (checkRes?.result?.result?.value !== true) await inject();
            await syncContextForSession(true);
          } catch {}
        };

        const getSettingsSnapshot = () => {
          const { activeConfig, cachedPatchVersion } = bundleCtrl.getState();
          return {
            ok: true,
            version: cachedPatchVersion,
            config: {
              enabled: activeConfig.enabled,
              channel: activeConfig.channel,
              modules: Object.assign({}, activeConfig.modules),
              contextLimit: activeConfig.contextLimit || 0,
              fallbackContextLimit: activeConfig.fallbackContextLimit || 512000,
              fonts: Object.assign({ mode: 'global', global: '', ui: '', chat: '', code: '' }, activeConfig.fonts || {}),
              updateRepo: activeConfig.updateRepo || ''
            },
            meta: {
              configPath: activeConfig.configPath || '',
              hasSqlite: Boolean(activeConfig.hasSqlite),
              installDir: ROOT_DIR,
              dataSource: 'conversation-db'
            },
            installedFonts: scanUserInstalledFonts()
          };
        };

        const sendSettingsState = async (reqId, out) => {
          const payloadJson = JSON.stringify(out)
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029');
          await send('Runtime.evaluate', {
            expression: `if (typeof window.__agy_on_settings_state === 'function') { window.__agy_on_settings_state(${JSON.stringify(reqId)}, ${payloadJson}); }`,
            returnByValue: false
          });
        };

        let initialAttachDone = false;
        let navDebounceTimer = null;
        ws.addEventListener('open', async () => {
          await send('Page.enable');
          await send('Runtime.enable');
          await send('Runtime.addBinding', { name: '__agyGetSettingsState' });
          await send('Runtime.addBinding', { name: '__agyUpdateSettings' });
          await send('Runtime.addBinding', { name: '__agyCheckUpdate' });
          await send('Runtime.addBinding', { name: '__agyApplyUpdate' });
          await send('Runtime.addBinding', { name: '__agyReload' });
          await send('Runtime.addBinding', { name: '__agyFileAction' });
          const { isHost, timedOut } = await verifyHostTarget();
          if (!isHost) {
            skippedNonHostTargets.set(
              target.id,
              getNextSkippedTargetEntry(skippedNonHostTargets.get(target.id), {
                origin: getTargetOriginKey(currentTargetUrl),
                nowMs: Date.now(),
                timedOut
              })
            );
            try {
              ws.close();
            } catch {}
            clearTimeout(attachTimeout);
            finishAttach(false);
            return;
          }
          skippedNonHostTargets.delete(target.id);
          hostConfirmed = true;
          const entryRef = attachedTargets.get(target.id);
          if (entryRef) entryRef.hostConfirmed = true;
          hadAttachedTarget = true;
          fastWatchUntilMs = 0;
          if (typeof cdpRelaunchCtrl.markCdpAttached === 'function') cdpRelaunchCtrl.markCdpAttached(endpoint.channel);
          console.log(`[agy-plugin] 已附着 ${target.id} (${target.title || 'Untitled'}) [${endpoint.channel}]`);
          await updateNewDocScript();
          const ok = await inject();
          await syncContextForSession(true);
          initialAttachDone = true;
          clearTimeout(attachTimeout);
          finishAttach(ok);
        });

        ws.addEventListener('message', (event) => {
          try {
            const msg = JSON.parse(String(event.data));
            if (msg.id && pendingCallbacks.has(msg.id)) {
              const cb = pendingCallbacks.get(msg.id);
              pendingCallbacks.delete(msg.id);
              cb(msg);
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agyGetSettingsState') {
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              void (async () => {
                await sendSettingsState(reqId, getSettingsSnapshot());
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agyUpdateSettings') {
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              const patch = req?.patch && typeof req.patch === 'object' ? req.patch : {};
              void (async () => {
                const writeRes = bundleCtrl.updateUserConfig(patch);
                if (!writeRes.ok) {
                  await sendSettingsState(reqId, {
                    ok: false,
                    error: writeRes.error || 'write failed',
                    ...getSettingsSnapshot()
                  });
                  return;
                }
                await sendSettingsState(reqId, getSettingsSnapshot());
                setTimeout(() => {
                  void (async () => {
                    for (const entry of attachedTargets.values()) {
                      if (!entry.hostConfirmed) continue;
                      try {
                        if (entry.updateNewDocScript) await entry.updateNewDocScript();
                        if (entry.inject) await entry.inject();
                        if (entry.syncContext) await entry.syncContext(true);
                      } catch {}
                    }
                  })();
                }, 80);
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agyCheckUpdate') {
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              void (async () => {
                const { activeConfig } = bundleCtrl.getState();
                const repo = String(req.repo || activeConfig.updateRepo || '').trim();
                let result;
                try {
                  result = await checkForUpdates({ repo, targetDir: ROOT_DIR });
                } catch (err) {
                  result = { ok: false, status: 'error', error: err?.message || String(err) };
                }
                await sendSettingsState(reqId, result);
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agyApplyUpdate') {
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              void (async () => {
                const { activeConfig } = bundleCtrl.getState();
                const repo = String(req.repo || activeConfig.updateRepo || '').trim();
                let result;
                try {
                  result = await applyPluginUpdate({
                    repo,
                    targetDir: ROOT_DIR,
                    ref: String(req.ref || 'main')
                  });
                } catch (err) {
                  result = { ok: false, applied: false, error: err?.message || String(err) };
                }
                await sendSettingsState(reqId, result);
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agyFileAction') {
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              void (async () => {
                const action = req?.action === 'reveal' ? 'reveal' : req?.action === 'resolve' ? 'resolve' : '';
                let result;
                if (!action) {
                  result = { ok: false, error: '不支持的操作' };
                } else {
                  try {
                    const located = action === 'reveal' ? await revealRequested(req) : await locateRequested(req);
                    result = { ok: true, path: located.path, directory: located.directory };
                  } catch (err) {
                    result = { ok: false, error: err?.message || '无法定位文件' };
                  }
                }
                const payloadJson = JSON.stringify(result)
                  .replace(/\u2028/g, '\\u2028')
                  .replace(/\u2029/g, '\\u2029');
                try {
                  await send('Runtime.evaluate', {
                    expression: `if (typeof window.__agy_on_file_action === 'function') { window.__agy_on_file_action(${JSON.stringify(reqId)}, ${payloadJson}); }`,
                    returnByValue: false
                  });
                } catch {}
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agyReload') {
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              void (async () => {
                try {
                  bundleCtrl.rebuildBundleIfNeeded(true);
                } catch {}
                const { cachedPatchVersion } = bundleCtrl.getState();
                await sendSettingsState(reqId, { ok: true, reloaded: true, version: cachedPatchVersion });
                setTimeout(() => {
                  void (async () => {
                    for (const entry of attachedTargets.values()) {
                      if (!entry.hostConfirmed) continue;
                      try {
                        if (entry.updateNewDocScript) await entry.updateNewDocScript();
                        if (entry.inject) await entry.inject();
                        if (entry.syncContext) await entry.syncContext(true);
                      } catch {}
                    }
                  })();
                }, 60);
              })();
              return;
            }
            if (!initialAttachDone) return;
            if (msg.method === 'Page.frameNavigated' || msg.method === 'Page.loadEventFired' || msg.method === 'Page.domContentEventFired') {
              if (!msg.params?.frame || !msg.params.frame.parentId) {
                if (navDebounceTimer) clearTimeout(navDebounceTimer);
                navDebounceTimer = setTimeout(() => {
                  navDebounceTimer = null;
                  checkAndInject();
                }, 120);
              }
            }
          } catch {}
        });

        const closeHandler = () => {
          clearTimeout(attachTimeout);
          if (navDebounceTimer) clearTimeout(navDebounceTimer);
          for (const [, cb] of pendingCallbacks) cb(null);
          pendingCallbacks.clear();
          const wasAttached = attachedTargets.delete(target.id);
          if (wasAttached && hadAttachedTarget && attachedTargets.size === 0 && !runOnce && !superseded) triggerFastWatch(30000);
          finishAttach(false);
        };
        ws.addEventListener('close', closeHandler);
        ws.addEventListener('error', closeHandler);
        attachedTargets.set(target.id, {
          ws,
          updateNewDocScript,
          checkAndInject,
          inject,
          syncContext: syncContextForSession,
          endpoint,
          hostConfirmed,
          updateTargetUrl: (url) => {
            if (url) currentTargetUrl = url;
          }
        });
      } catch {
        clearTimeout(attachTimeout);
        finishAttach(false);
      }
    });
  }

  async function sync() {
    if (isSyncing) return;
    if (!checkLockOwnership()) return;
    isSyncing = true;
    syncTickCount = (syncTickCount + 1) % 6000;
    try {
      if (syncTickCount % 24 === 1) trimDaemonLogsIfNeeded(runOnce);
      const bundleChanged = bundleCtrl.rebuildBundleIfNeeded();
      const { activeConfig } = bundleCtrl.getState();
      const shouldHeartbeatCheck = bundleChanged || syncTickCount % 6 === 1;
      const nowMs = Date.now();
      const shouldDiscoverTargets =
        runOnce || bundleChanged || attachedTargets.size === 0 || nowMs - lastTargetDiscoveryMs >= TARGET_DISCOVERY_INTERVAL_MS;

      if (!shouldDiscoverTargets) {
        for (const entry of attachedTargets.values()) {
          if (entry.hostConfirmed && shouldHeartbeatCheck && entry.checkAndInject) await entry.checkAndInject();
          if (entry.hostConfirmed && entry.syncContext) await entry.syncContext(false);
        }
        return;
      }

      lastTargetDiscoveryMs = nowMs;
      const activeTargetIds = new Set();
      const seenRawTargetIds = new Set();
      const reachableChannels = new Set();
      const pendingPages = [];
      const probedPorts = new Set();

      for (const endpoint of activeConfig.endpoints) {
        const port = readPortFromFile(endpoint.portFile);
        let targets = [];
        if (port && !probedPorts.has(port)) {
          probedPorts.add(port);
          targets = await fetchTargetsFromPort(port);
        }
        if (
          targets.length === 0 &&
          endpoint.channelInstalled !== false &&
          endpoint.fallbackPort &&
          !probedPorts.has(endpoint.fallbackPort) &&
          (runOnce || nowMs >= (fallbackBackoffUntil.get(endpoint.fallbackPort) || 0))
        ) {
          probedPorts.add(endpoint.fallbackPort);
          targets = await fetchTargetsFromPort(endpoint.fallbackPort);
          if (targets.length === 0) fallbackBackoffUntil.set(endpoint.fallbackPort, nowMs + 10000);
          else fallbackBackoffUntil.delete(endpoint.fallbackPort);
        }
        if (targets.length === 0) continue;
        reachableChannels.add(endpoint.channel);
        for (const t of targets) {
          if (!t?.id) continue;
          seenRawTargetIds.add(t.id);
          const skipped = skippedNonHostTargets.get(t.id);
          if (skipped && (!sharedIsAllowedOrigin(t.url, activeConfig.allowedOrigins) || getTargetOriginKey(t.url) !== skipped.origin)) {
            skippedNonHostTargets.delete(t.id);
          }
        }
        const pages = targets.filter(
          (t) =>
            t.type === 'page' &&
            t.webSocketDebuggerUrl &&
            !String(t.url || '').startsWith('devtools://') &&
            sharedIsAllowedOrigin(t.url, activeConfig.allowedOrigins) &&
            !String(t.title || '').includes('Launchpad') &&
            !isSkippedTargetCoolingDown(skippedNonHostTargets.get(t.id), getTargetOriginKey(t.url), nowMs)
        );
        for (const page of pages) {
          activeTargetIds.add(page.id);
          pendingPages.push({ page, endpoint });
        }
      }

      const attachPromises = [];
      for (const { page, endpoint } of pendingPages) {
        if (!attachedTargets.has(page.id)) {
          attachPromises.push(attachTarget(page, endpoint));
        } else {
          const entry = attachedTargets.get(page.id);
          entry.endpoint = endpoint;
          entry.updateTargetUrl?.(page.url);
          if (entry.hostConfirmed) {
            if (bundleChanged && entry.updateNewDocScript) await entry.updateNewDocScript();
            if (shouldHeartbeatCheck && entry.checkAndInject) await entry.checkAndInject();
            if (entry.syncContext) await entry.syncContext(false);
          }
        }
      }
      if (attachPromises.length > 0) await Promise.allSettled(attachPromises);

      for (const [id, entry] of attachedTargets.entries()) {
        if (!activeTargetIds.has(id)) {
          try {
            entry.ws.close();
          } catch {}
          attachedTargets.delete(id);
        }
      }

      if (pendingPages.length === 0 && attachedTargets.size === 0) {
        const relaunched = cdpRelaunchCtrl.maybeAutoRelaunchColdStartWithoutCdp({
          activeConfig,
          safeMode,
          runOnce,
          rootDir: ROOT_DIR,
          reachableChannels
        });
        if (relaunched) triggerFastWatch(20000);
      }

      if (seenRawTargetIds.size > 0) {
        for (const id of skippedNonHostTargets.keys()) {
          if (!seenRawTargetIds.has(id)) skippedNonHostTargets.delete(id);
        }
      }
    } finally {
      isSyncing = false;
    }
  }

  function closeAll() {
    for (const [, entry] of attachedTargets.entries()) {
      try {
        entry.ws.close();
      } catch {}
    }
    attachedTargets.clear();
  }

  function getNextSyncDelayMs() {
    if (!runOnce && attachedTargets.size === 0 && Date.now() < fastWatchUntilMs) return FAST_WATCH_INTERVAL_MS;
    return NORMAL_SYNC_INTERVAL_MS;
  }

  return { sync, closeAll, getNextSyncDelayMs };
}
