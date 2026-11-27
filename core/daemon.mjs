#!/usr/bin/env node
/**
 * agy-plugin daemon：附着 Antigravity 的 CDP，注入中文界面与上下文用量。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDaemonCliArgs, createBundleController } from './daemon/paths.mjs';
import { acquireDaemonPidLock, trimDaemonLogsIfNeeded, createCdpManager } from './daemon/cdp-bridge.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const cliOpts = parseDaemonCliArgs(process.argv.slice(2));

let DatabaseSync = null;
try {
  const sqliteMod = await import('node:sqlite').catch(() => null);
  if (sqliteMod && typeof sqliteMod.DatabaseSync === 'function') DatabaseSync = sqliteMod.DatabaseSync;
} catch {
  DatabaseSync = null;
}

const bundleCtrl = createBundleController({
  safeMode: cliOpts.safeMode,
  cliChannel: cliOpts.cliChannel,
  hasSqlite: Boolean(DatabaseSync),
  cliOpts
});

let contextReader = null;
const contextModulePath = path.join(__dirname, 'daemon', 'context-metrics.mjs');
if (DatabaseSync && fs.existsSync(contextModulePath)) {
  try {
    const mod = await import('./daemon/context-metrics.mjs');
    if (typeof mod.createContextMetricsReader === 'function') {
      contextReader = mod.createContextMetricsReader({
        getDatabaseSync: () => DatabaseSync,
        getConfig: () => bundleCtrl.getState().activeConfig
      });
    }
  } catch {
    contextReader = null;
  }
}

let activePidLock = null;
let syncTimer = null;
let daemonStopping = false;

function stopSyncLoop() {
  daemonStopping = true;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
}

function scheduleNextSync(overrideDelayMs = null) {
  if (daemonStopping || cliOpts.runOnce) return;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  const delay =
    Number.isFinite(overrideDelayMs) && overrideDelayMs >= 100
      ? overrideDelayMs
      : typeof cdpManager.getNextSyncDelayMs === 'function'
        ? cdpManager.getNextSyncDelayMs()
        : 2500;
  syncTimer = setTimeout(async () => {
    syncTimer = null;
    if (daemonStopping) return;
    try {
      await cdpManager.sync();
    } finally {
      scheduleNextSync();
    }
  }, delay);
}

const cdpManager = createCdpManager({
  bundleCtrl,
  contextReader,
  runOnce: cliOpts.runOnce,
  safeMode: cliOpts.safeMode,
  getPidLock: () => activePidLock,
  onSuperseded: () => {
    stopSyncLoop();
    process.exit(0);
  },
  onFastWatch: (delayMs) => {
    if (syncTimer) scheduleNextSync(delayMs);
  }
});

export async function startDaemon() {
  if (globalThis.__ag_daemon_started) return;
  globalThis.__ag_daemon_started = true;
  activePidLock = acquireDaemonPidLock(cliOpts.cliChannel, cliOpts.runOnce, () => {
    stopSyncLoop();
    cdpManager.closeAll();
  });
  trimDaemonLogsIfNeeded(cliOpts.runOnce);
  bundleCtrl.rebuildBundleIfNeeded();
  const { activeConfig, cachedPatchVersion } = bundleCtrl.getState();
  console.log(
    `[agy-plugin] 已启动 ${cachedPatchVersion} | channel=${activeConfig.channel} | i18n=${activeConfig.modules.i18n} | context=${activeConfig.modules.contextUsage} | safeMode=${cliOpts.safeMode}`
  );
  await cdpManager.sync();
  if (cliOpts.runOnce) {
    cdpManager.closeAll();
    process.exit(0);
  }
  scheduleNextSync();
}

const invokedArg = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectDaemon =
  invokedArg === path.resolve(__filename) || path.basename(invokedArg) === 'agy-plugin-daemon.mjs';

if (process.env.AGY_PLUGIN_LIBRARY !== '1' && isDirectDaemon) {
  await startDaemon();
}
