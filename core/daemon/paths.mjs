/**
 * 通道路径与注入包。运行时拼接 head / i18n / 上下文圆环 / tail，并注入圆环样式。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { RUNTIME_FILES } from '../installer/features.mjs';
import { SERVICE_IDS } from '../identity.mjs';
import { DEFAULT_ALLOWED_ORIGINS, extractJsoncNumberProperty, stripUtf8Bom } from '../shared.mjs';
import { DEFAULT_FONTS, normalizeFontsConfig } from './fonts.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '../..');
export const CORE_DIR = path.join(ROOT_DIR, 'core');
export const RUNTIME_DIR = path.join(CORE_DIR, 'runtime');
export const STYLES_DIR = path.join(CORE_DIR, 'styles');
export const USER_DIR = path.join(ROOT_DIR, 'user');

function readBaseVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
    return pkg.version || '0.1.0';
  } catch {
    return '0.1.0';
  }
}

export const BASE_VERSION = readBaseVersion();

const EDITABLE_MODULE_KEYS = new Set([
  'i18n',
  'contextUsage',
  'navigator',
  'effortSlider',
  'pixelPets',
  'fileMenu',
  'taskProgress',
  'cdpAutoRelaunch'
]);
const VALID_CHANNELS = new Set(['auto', 'stable', 'insiders']);
const CONTEXT_LIMIT_MIN = 1000;
const CONTEXT_LIMIT_MAX = 10000000;
const VALID_UPDATE_REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function readLimit(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n);
}

export function sanitizeConfigPatch(currentCfg, patch) {
  const base = currentCfg && typeof currentCfg === 'object' ? JSON.parse(JSON.stringify(currentCfg)) : {};
  if (!patch || typeof patch !== 'object') return base;

  if (patch.modules && typeof patch.modules === 'object') {
    const nextModules = base.modules && typeof base.modules === 'object' ? { ...base.modules } : {};
    for (const [key, value] of Object.entries(patch.modules)) {
      if (EDITABLE_MODULE_KEYS.has(key) && typeof value === 'boolean') nextModules[key] = value;
    }
    base.modules = nextModules;
  }

  if (typeof patch.channel === 'string' && VALID_CHANNELS.has(patch.channel)) {
    base.channel = patch.channel;
  }

  if (patch.contextLimit !== undefined) {
    const next = readLimit(patch.contextLimit);
    if (next === 0 || (next >= CONTEXT_LIMIT_MIN && next <= CONTEXT_LIMIT_MAX)) {
      base.contextLimit = next;
    }
  }

  if (patch.fallbackContextLimit !== undefined) {
    const next = readLimit(patch.fallbackContextLimit);
    if (next >= CONTEXT_LIMIT_MIN && next <= CONTEXT_LIMIT_MAX) {
      base.fallbackContextLimit = next;
    }
  }

  if (patch.fonts && typeof patch.fonts === 'object') {
    base.fonts = normalizeFontsConfig(Object.assign({}, normalizeFontsConfig(base.fonts), patch.fonts));
  }

  if (typeof patch.updateRepo === 'string') {
    const repo = patch.updateRepo.trim();
    if (!repo) base.updateRepo = '';
    else if (VALID_UPDATE_REPO_RE.test(repo)) base.updateRepo = repo;
  }

  return base;
}

export function parseDaemonCliArgs(argv = process.argv.slice(2)) {
  const hasFlag = (flag) => argv.some((a) => a === flag || a.startsWith(flag + '='));
  const getArg = (flag, fallback = null) => {
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === flag && i + 1 < argv.length) return argv[i + 1];
      if (argv[i].startsWith(flag + '=')) return argv[i].slice(flag.length + 1);
    }
    return fallback;
  };
  return {
    safeMode: hasFlag('--safe-mode'),
    runOnce: hasFlag('--once'),
    cliChannel: getArg('--channel', null),
    portFile: getArg('--port-file', ''),
    conversationsDir: getArg('--conversations-dir', '')
  };
}

export function readJsonSafe(filePath, fallback = {}) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(stripUtf8Bom(fs.readFileSync(filePath, 'utf8')));
  } catch {
    return fallback;
  }
}

function readRequired(filePath) {
  if (!fs.existsSync(filePath)) throw new Error(`缺少注入文件: ${filePath}`);
  return fs.readFileSync(filePath, 'utf8');
}

export function buildUiLibPrelude() {
  const raw = fs.readFileSync(path.join(CORE_DIR, 'lib', 'ui-features.mjs'), 'utf8');
  const names = [...raw.matchAll(/^export function ([A-Za-z0-9_]+)/gm)].map((match) => match[1]);
  if (names.length === 0) throw new Error('ui-features.mjs 没有可注入的函数');
  const body = raw.replace(/^export function /gm, 'function ');
  return `const __agyLib = (() => {\n${body}\nreturn Object.freeze({ ${names.join(', ')} });\n})();\n`;
}

function readTextSafe(filePath, fallback = '') {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return fallback;
  }
}

function listSortedFiles(dir, suffix) {
  try {
    return fs
      .readdirSync(dir)
      .filter((name) => name.endsWith(suffix))
      .sort((a, b) => a.localeCompare(b))
      .map((name) => path.join(dir, name));
  } catch {
    return [];
  }
}

function getFileMtimeSig(filePath) {
  try {
    const st = fs.statSync(filePath, { throwIfNoEntry: false });
    return st ? `${st.mtimeMs}:${st.size}` : '0:0';
  } catch {
    return '0:0';
  }
}

export function normalizeOverrideDict(rawObj) {
  if (!rawObj || typeof rawObj !== 'object') return {};
  const source = rawObj.exact && typeof rawObj.exact === 'object' ? rawObj.exact : rawObj;
  const clean = {};
  for (const [key, value] of Object.entries(source)) {
    if (key.startsWith('_')) continue;
    if (typeof value === 'string') clean[key] = value;
  }
  return clean;
}

export function resolveChannelPaths(singleChannel = 'stable', userCfg = {}, cliOpts = {}) {
  const home = os.homedir();
  const isInsiders = singleChannel === 'insiders';
  const appDirName = isInsiders ? 'Antigravity - Insiders' : 'Antigravity';
  const geminiSubDir = isInsiders ? '.gemini/antigravity-insiders' : '.gemini/antigravity';
  let defaultPortFile;
  if (process.platform === 'darwin') {
    defaultPortFile = path.join(home, 'Library', 'Application Support', appDirName, 'DevToolsActivePort');
  } else if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    defaultPortFile = path.join(appData, appDirName, 'DevToolsActivePort');
  } else {
    const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
    defaultPortFile = path.join(xdgConfig, appDirName, 'DevToolsActivePort');
  }
  const dotDir = path.join(home, isInsiders ? '.antigravity-insiders' : '.antigravity');
  const argvPath = path.join(dotDir, 'argv.json');
  let fallbackPort = isInsiders ? 9223 : 9222;
  try {
    if (fs.existsSync(argvPath)) {
      const parsedPort = extractJsoncNumberProperty(fs.readFileSync(argvPath, 'utf8'), 'remote-debugging-port');
      if (parsedPort && parsedPort > 0) fallbackPort = parsedPort;
    }
  } catch {}
  const portFile = cliOpts.portFile || userCfg.portFile || defaultPortFile;
  return {
    channel: singleChannel,
    portFile,
    fallbackPort: Number(userCfg.fallbackPort) > 0 ? Number(userCfg.fallbackPort) : fallbackPort,
    channelInstalled: fs.existsSync(portFile) || fs.existsSync(path.dirname(defaultPortFile)) || fs.existsSync(dotDir),
    conversationsDir: cliOpts.conversationsDir || userCfg.conversationsDir || path.join(home, geminiSubDir, 'conversations')
  };
}

export function resolveActiveChannelEndpoints(channelMode = 'auto', userCfg = {}, cliOpts = {}) {
  if (cliOpts.portFile || userCfg.portFile) {
    return [resolveChannelPaths(channelMode === 'insiders' ? 'insiders' : 'stable', userCfg, cliOpts)];
  }
  if (channelMode === 'stable' || channelMode === 'insiders') return [resolveChannelPaths(channelMode, userCfg, cliOpts)];
  return [resolveChannelPaths('stable', userCfg, cliOpts), resolveChannelPaths('insiders', userCfg, cliOpts)];
}

export function createBundleController({ safeMode = false, cliChannel = null, cliOpts = {}, hasSqlite = true } = {}) {
  let cachedBundleSig = '';
  let cachedInjectScript = '';
  let cachedPatchVersion = '';
  let activeConfig = {
    enabled: true,
    channel: 'auto',
    product: SERVICE_IDS.productName,
    modules: {
      i18n: true,
      contextUsage: true,
      navigator: true,
      effortSlider: true,
      pixelPets: true,
      fileMenu: true,
      taskProgress: true,
      cdpAutoRelaunch: true
    },
    contextLimit: 0,
    fallbackContextLimit: 512000,
    fonts: Object.assign({}, DEFAULT_FONTS),
    updateRepo: '',
    selectors: {},
    allowedOrigins: DEFAULT_ALLOWED_ORIGINS,
    endpoints: []
  };

  function rebuildBundleIfNeeded(force = false) {
    const runtimePaths = RUNTIME_FILES.map((name) => path.join(RUNTIME_DIR, name));
    const stylePaths = listSortedFiles(STYLES_DIR, '.css');
    const dictPath = path.join(CORE_DIR, 'i18n.json');
    const userFiles = safeMode
      ? []
      : [path.join(USER_DIR, 'config.json'), path.join(USER_DIR, 'i18n.override.json')];
    const sig =
      [...runtimePaths, ...stylePaths, dictPath, ...userFiles].map(getFileMtimeSig).join('|') +
      `|safe:${safeMode}|cli:${cliChannel || ''}|sqlite:${hasSqlite}`;
    if (!force && sig === cachedBundleSig && cachedInjectScript) return false;

    const userCfg = safeMode ? {} : readJsonSafe(path.join(USER_DIR, 'config.json'), {});
    const enabled = safeMode ? true : userCfg.enabled !== false;
    const channel = cliChannel || userCfg.channel || 'auto';
    const rawModules = userCfg.modules && typeof userCfg.modules === 'object' ? userCfg.modules : {};
    const modules = {
      i18n:
        rawModules.i18n !== false &&
        fs.existsSync(dictPath) &&
        fs.existsSync(path.join(RUNTIME_DIR, '60-i18n-engine.js')),
      contextUsage:
        rawModules.contextUsage !== false &&
        hasSqlite &&
        fs.existsSync(path.join(RUNTIME_DIR, '65-context-ring.js')) &&
        stylePaths.length > 0,
      navigator:
        rawModules.navigator !== false && fs.existsSync(path.join(RUNTIME_DIR, '80-turn-navigator.js')),
      effortSlider:
        rawModules.effortSlider !== false &&
        fs.existsSync(path.join(RUNTIME_DIR, '71-effort-slider-vendor.js')) &&
        fs.existsSync(path.join(RUNTIME_DIR, '72-effort-slider.js')),
      pixelPets:
        rawModules.pixelPets !== false &&
        fs.existsSync(path.join(RUNTIME_DIR, '85-pixel-pets.js')) &&
        fs.existsSync(path.join(STYLES_DIR, '40-pixel-pets.css')),
      fileMenu: rawModules.fileMenu !== false && fs.existsSync(path.join(RUNTIME_DIR, '87-file-menu.js')),
      taskProgress:
        rawModules.taskProgress !== false && fs.existsSync(path.join(RUNTIME_DIR, '88-task-card.js')),
      cdpAutoRelaunch: rawModules.cdpAutoRelaunch !== false
    };
    const manualContextLimit = Number(userCfg.contextLimit) > 0 ? Math.round(Number(userCfg.contextLimit)) : 0;
    const fallbackContextLimit =
      Number(userCfg.fallbackContextLimit) > 0 ? Math.round(Number(userCfg.fallbackContextLimit)) : 512000;
    const fonts = normalizeFontsConfig(userCfg.fonts);
    const updateRepo =
      typeof userCfg.updateRepo === 'string' && VALID_UPDATE_REPO_RE.test(userCfg.updateRepo.trim())
        ? userCfg.updateRepo.trim()
        : '';
    const endpoints = resolveActiveChannelEndpoints(channel, userCfg, cliOpts);
    const selectors = userCfg.selectors && typeof userCfg.selectors === 'object' ? userCfg.selectors : {};
    activeConfig = {
      enabled,
      channel,
      product: SERVICE_IDS.productName,
      modules,
      contextLimit: manualContextLimit,
      fallbackContextLimit,
      fonts,
      updateRepo,
      configPath: path.join(USER_DIR, 'config.json'),
      hasSqlite: Boolean(hasSqlite),
      selectors,
      allowedOrigins: Array.isArray(userCfg.allowedOrigins) ? userCfg.allowedOrigins : DEFAULT_ALLOWED_ORIGINS,
      endpoints
    };

    const runtimeTemplate = buildUiLibPrelude() + runtimePaths.map((filePath) => readRequired(filePath)).join('\n');
    const cssText = stylePaths.map((filePath) => readTextSafe(filePath, '')).join('\n\n');
    const baseDict = modules.i18n ? readJsonSafe(dictPath, {}) : {};
    const overrideDict = modules.i18n && !safeMode ? normalizeOverrideDict(readJsonSafe(path.join(USER_DIR, 'i18n.override.json'), {})) : {};
    const mergedDict = modules.i18n ? Object.assign({}, baseDict, overrideDict) : {};
    const hash = crypto
      .createHash('sha256')
      .update(String(enabled))
      .update(runtimeTemplate)
      .update(cssText)
      .update(JSON.stringify(mergedDict))
      .update(JSON.stringify({ modules, selectors, manualContextLimit, fallbackContextLimit, fonts, updateRepo }))
      .digest('hex')
      .slice(0, 8);
    const channelTag = channel === 'insiders' ? 'insiders' : channel === 'stable' ? 'stable' : 'auto';
    cachedPatchVersion = `${BASE_VERSION}-${channelTag}-${hash}`;
    const bootPayload = {
      version: cachedPatchVersion,
      product: SERVICE_IDS.productName,
      platform: process.platform,
      enabled,
      cssText,
      i18nDict: mergedDict,
      modules,
      contextLimit: manualContextLimit,
      fallbackContextLimit,
      fonts,
      updateRepo,
      userConfigPath: path.join(USER_DIR, 'config.json'),
      capabilities: { sqlite: Boolean(hasSqlite) },
      selectors,
      userConfig: { enabled, channel, modules, contextLimit: manualContextLimit, fallbackContextLimit, fonts, updateRepo }
    };
    const marker = '})(__AG_BOOT_PAYLOAD__);';
    if (!runtimeTemplate.includes(marker)) throw new Error('运行时尾部缺少 __AG_BOOT_PAYLOAD__ 闭合');
    cachedInjectScript = runtimeTemplate.replace(marker, () => `})(${JSON.stringify(bootPayload)});`);
    cachedBundleSig = sig;
    return true;
  }

  function updateUserConfig(patch) {
    if (safeMode) return { ok: false, error: 'safeMode enabled' };
    const cfgPath = path.join(USER_DIR, 'config.json');
    try {
      fs.mkdirSync(USER_DIR, { recursive: true });
      const current = readJsonSafe(cfgPath, {});
      const next = sanitizeConfigPatch(current, patch);
      const serialized = `${JSON.stringify(next, null, 2)}\n`;
      const tmpPath = `${cfgPath}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(tmpPath, serialized, 'utf8');
      try {
        fs.renameSync(tmpPath, cfgPath);
      } catch {
        fs.writeFileSync(cfgPath, serialized, 'utf8');
        try {
          fs.unlinkSync(tmpPath);
        } catch {}
      }
      cachedBundleSig = '';
      rebuildBundleIfNeeded();
      return { ok: true, config: activeConfig };
    } catch (err) {
      return { ok: false, error: err?.message || String(err || 'write failed') };
    }
  }

  return {
    rebuildBundleIfNeeded,
    updateUserConfig,
    getState: () => ({ activeConfig, cachedInjectScript, cachedPatchVersion })
  };
}
