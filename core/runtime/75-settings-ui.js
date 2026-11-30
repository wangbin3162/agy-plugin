/**
 * Part 75: agy-plugin 设置页
 * 挂载到 Antigravity 原生 Settings 侧栏；修改经 CDP binding 写入 user/config.json 并热重载。
 */
  const AGY_SETTINGS_IDS = [
    'agy-settings-nav-divider',
    'agy-settings-nav-wrap',
    'agy-settings-pane'
  ];
  const AGY_SETTINGS_STRINGS = {
    zh: {
      navTitle: 'agy-plugin',
      pageTitle: 'agy-plugin',
      subtitle: '中文界面、上下文圆环与悬停明细。修改会实时写入 user/config.json 并热重载。',
      saved: '已保存',
      saving: '保存中…',
      saveFailed: '保存失败',
      refresh: '重新读取配置',
      secCore: '功能',
      modI18n: '中文界面',
      modI18nDesc: '原地汉化工作台文案、占位符与无障碍标签；关闭后恢复英文。',
      modContext: '上下文用量圆环',
      modContextDesc: '在输入框工具栏显示圆环与百分比，悬停查看上下文分类、缓存和压缩次数。',
      modNavigator: '对话节点导航',
      modNavigatorDesc: '在对话左侧显示轮次短条，悬停预览提问与回答，点击跳转；会隐藏原生轮次条。',
      modEffort: '思考强度滑块',
      modEffortDesc: '在模型选择菜单底部显示推理档位滑块，拖动即可切换 Low / Medium / High 等档位。',
      modPets: '像素宠物',
      modPetsDesc: '在输入框上方显示小钳和紫团两只像素宠物，点击宠物会跳一下。',
      modFileMenu: '文件右键菜单',
      modFileMenuDesc: '右键文件、图片或产出物时，可在访达中定位所在目录，或复制路径。',
      modTaskCard: '任务进度卡',
      modTaskCardDesc: '对话执行时显示可拖拽的任务卡，汇总清单、当前步骤和耗时。',
      modAuto: '自动重拉 CDP',
      modAutoDesc: '应用未带调试端口启动时，自动尝试重拉。',
      contextUnavailable: '当前 Node 无法读取会话库，上下文功能已停用。',
      secContext: '上下文',
      limitLabel: '上下文上限',
      limitDesc: '自动模式读取会话记录里的 maxCtx；手动模式覆盖所有模型。',
      limitAuto: '自动读取',
      limitManual: '手动指定',
      limitPlaceholder: '例如 512000',
      fallbackLabel: '兜底上限',
      fallbackDesc: '会话记录缺少 maxCtx 时使用。',
      tokens: 'tokens',
      invalidLimit: '请输入 1000 到 10000000 之间的整数。',
      secFonts: '字体',
      fontDesc: '选择本机已安装字体；分区模式可分别设置界面、对话和代码。',
      fontModeGlobal: '全局',
      fontModeSplit: '分区',
      fontGlobal: '全局字体',
      fontUi: '界面字体',
      fontChat: '对话字体',
      fontCode: '代码字体',
      fontDefault: '跟随默认',
      fontReset: '重置字体',
      fontsEmpty: '没有扫描到可用字体，当前只能使用默认字体。',
      fontCodeHint: '代码字体只接受等宽字体列表。',
      secChannel: '应用通道',
      channelDesc: '切换后 daemon 会监听对应安装版本的 CDP 端口。',
      chAuto: '自动',
      chStable: '稳定版',
      chInsiders: 'Insiders',
      secAbout: '关于',
      versionLabel: '插件版本',
      configLabel: '配置文件',
      sourceLabel: '数据来源',
      sourceValue: '本地会话库（只读）',
      sqliteLabel: '会话库读取',
      sqliteOn: '可用',
      sqliteOff: '不可用',
      secUpdate: '版本与更新',
      updateRepoLabel: '更新源',
      updateRepoDesc: 'GitHub 仓库，格式 owner/repo；留空时只显示本地版本。',
      updateRepoPlaceholder: 'owner/repo',
      checkUpdate: '检查更新',
      applyUpdate: '应用更新',
      reloadPlugin: '重新载入',
      updateIdle: '尚未检查',
      updateNotConfigured: '未配置更新源',
      updateChecking: '正在检查…',
      updateUpToDate: '已是最新版本',
      updateAvailable: '发现新版本',
      updateMainDiff: '主分支有更新',
      updateAhead: '本地版本更新',
      updateError: '检查失败',
      updateApplying: '正在下载并应用…',
      updateApplied: '已应用，等待后台重启',
      updateConfirm: '将从更新源下载文件并覆盖 core/，保留 user/。继续？',
      updateRelease: '打开 Release',
      updateChanges: '个文件有变化',
      updateStatusLabel: '状态',
      backendMissing: '后台 daemon 未连接，配置暂时无法保存。'
    },
    en: {
      navTitle: 'agy-plugin',
      pageTitle: 'agy-plugin',
      subtitle: 'Chinese UI, context ring and hover details. Changes are written to user/config.json and hot-reloaded.',
      saved: 'Saved',
      saving: 'Saving…',
      saveFailed: 'Save failed',
      refresh: 'Reload config',
      secCore: 'Features',
      modI18n: 'Chinese interface',
      modI18nDesc: 'Translates workbench copy, placeholders and aria labels in place; turn off to restore English.',
      modContext: 'Context usage ring',
      modContextDesc: 'Shows the context ring and percentage in the composer; hover for categories, cache and compactions.',
      modNavigator: 'Conversation navigator',
      modNavigatorDesc: 'Shows turn bars on the left with hover previews and click-to-jump; hides the native turn rail.',
      modEffort: 'Reasoning effort slider',
      modEffortDesc: 'Adds a reasoning-level slider to the model menu; drag to switch Low / Medium / High.',
      modPets: 'Pixel pets',
      modPetsDesc: 'Shows Clawd and Mochi above the composer; click a pet to make it hop.',
      modFileMenu: 'File context menu',
      modFileMenuDesc: 'Right-click a file, image, or artifact to reveal it in Finder or copy its path.',
      modTaskCard: 'Task progress card',
      modTaskCardDesc: 'Shows a draggable card with the checklist, current step, and elapsed time.',
      modAuto: 'Auto relaunch with CDP',
      modAutoDesc: 'Relaunch the app with a debugging port when it was started without one.',
      contextUnavailable: 'This Node build cannot read the conversation database; context features are disabled.',
      secContext: 'Context',
      limitLabel: 'Context limit',
      limitDesc: 'Auto uses maxCtx from the conversation record; manual overrides every model.',
      limitAuto: 'Auto',
      limitManual: 'Manual',
      limitPlaceholder: 'e.g. 512000',
      fallbackLabel: 'Fallback limit',
      fallbackDesc: 'Used when the conversation record has no maxCtx.',
      tokens: 'tokens',
      invalidLimit: 'Enter an integer between 1000 and 10000000.',
      secFonts: 'Fonts',
      fontDesc: 'Pick installed local fonts; split mode controls UI, chat and code separately.',
      fontModeGlobal: 'Global',
      fontModeSplit: 'Split',
      fontGlobal: 'Global font',
      fontUi: 'UI font',
      fontChat: 'Chat font',
      fontCode: 'Code font',
      fontDefault: 'Follow default',
      fontReset: 'Reset fonts',
      fontsEmpty: 'No local fonts detected; only the default font is available.',
      fontCodeHint: 'Code font accepts monospace families.',
      secChannel: 'App channel',
      channelDesc: 'The daemon follows the CDP port of the selected installation.',
      chAuto: 'Auto',
      chStable: 'Stable',
      chInsiders: 'Insiders',
      secAbout: 'About',
      versionLabel: 'Version',
      configLabel: 'Config file',
      sourceLabel: 'Data source',
      sourceValue: 'Local conversation database (read-only)',
      sqliteLabel: 'Database reader',
      sqliteOn: 'Available',
      sqliteOff: 'Unavailable',
      secUpdate: 'Version & updates',
      updateRepoLabel: 'Update source',
      updateRepoDesc: 'GitHub repository as owner/repo; leave empty to show local version only.',
      updateRepoPlaceholder: 'owner/repo',
      checkUpdate: 'Check',
      applyUpdate: 'Apply update',
      reloadPlugin: 'Reload',
      updateIdle: 'Not checked yet',
      updateNotConfigured: 'Update source not configured',
      updateChecking: 'Checking…',
      updateUpToDate: 'Up to date',
      updateAvailable: 'Update available',
      updateMainDiff: 'Main branch changed',
      updateAhead: 'Local version is ahead',
      updateError: 'Check failed',
      updateApplying: 'Downloading and applying…',
      updateApplied: 'Applied; waiting for restart',
      updateConfirm: 'Download files from the update source and replace core/ while keeping user/. Continue?',
      updateRelease: 'Open release',
      updateChanges: 'files changed',
      updateStatusLabel: 'Status',
      backendMissing: 'The background daemon is not connected; settings cannot be saved right now.'
    }
  };

  function agySettingsCleanupDom() {
    try {
      for (const id of AGY_SETTINGS_IDS) {
        const el = document.getElementById(id);
        if (el) el.remove();
      }
      document.querySelectorAll('[data-agy-plugin-settings-open]').forEach((el) => {
        el.removeAttribute('data-agy-plugin-settings-open');
      });
      document.querySelectorAll('[data-agy-settings-right-pane]').forEach((el) => {
        el.removeAttribute('data-agy-settings-right-pane');
      });
    } catch (e) {}
  }

  function agySettingsStart() {
    if (IS_SWARM_PLUGIN_FRAME || !ENABLED) {
      agySettingsCleanupDom();
      return;
    }
    if (typeof document === 'undefined' || !document.body) return;

    const bootCfg = boot.userConfig && typeof boot.userConfig === 'object' ? boot.userConfig : {};
    const bootCaps = boot.capabilities && typeof boot.capabilities === 'object' ? boot.capabilities : {};
    const shortVersion = (() => {
      const m = String(PATCH_VERSION || '').match(/^(\d+\.\d+\.\d+)/);
      return m ? m[1] : '0.1.0';
    })();

    let disposed = false;
    let scanTimer = null;
    let watchdogTimer = null;
    let savedTimer = null;
    let rpcSeq = 0;
    let activeDlg = null;
    let activeSidebar = null;
    let boundSidebarClick = null;
    const pending = new Map();

    function normalizeFonts(raw) {
      const src = raw && typeof raw === 'object' ? raw : {};
      const clean = (value) => String(value || '').trim();
      return {
        mode: src.mode === 'split' ? 'split' : 'global',
        global: clean(src.global),
        ui: clean(src.ui),
        chat: clean(src.chat),
        code: clean(src.code)
      };
    }

    function applyFontsNow() {
      if (typeof window.__agy_apply_user_fonts === 'function') {
        try {
          window.__agy_apply_user_fonts(state.fonts);
        } catch (e) {}
      }
    }

    const state = {
      channel: bootCfg.channel === 'stable' || bootCfg.channel === 'insiders' ? bootCfg.channel : 'auto',
      modules: Object.assign({}, bootCfg.modules || {}, MODULES),
      contextLimit: Number(bootCfg.contextLimit) > 0 ? Math.round(Number(bootCfg.contextLimit)) : 0,
      fallbackContextLimit:
        Number(bootCfg.fallbackContextLimit) > 0 ? Math.round(Number(bootCfg.fallbackContextLimit)) : 512000,
      limitMode: Number(bootCfg.contextLimit) > 0 ? 'manual' : 'auto',
      installDir: '',
      fonts: normalizeFonts(bootCfg.fonts || boot.fonts),
      updateRepo: typeof bootCfg.updateRepo === 'string' ? bootCfg.updateRepo : '',
      update: (() => {
        const cached =
          window.__agy_settings_update_cache && typeof window.__agy_settings_update_cache === 'object'
            ? Object.assign({}, window.__agy_settings_update_cache)
            : { status: 'idle', error: '', updateAvailable: false, canSyncMain: false, changedCount: 0 };
        if (cached.phase === 'checking' || cached.phase === 'applying' || cached.phase === 'reloading') {
          cached.phase = 'done';
        }
        return Object.assign({ phase: 'idle', status: 'idle', error: '' }, cached);
      })(),
      installedFonts:
        window.__agy_settings_fonts_cache && typeof window.__agy_settings_fonts_cache === 'object'
          ? {
              sans: Array.isArray(window.__agy_settings_fonts_cache.sans) ? window.__agy_settings_fonts_cache.sans : [],
              mono: Array.isArray(window.__agy_settings_fonts_cache.mono) ? window.__agy_settings_fonts_cache.mono : []
            }
          : { sans: [], mono: [] },
      configPath: boot.userConfigPath || '',
      hasSqlite: bootCaps.sqlite !== false,
      saving: false,
      error: '',
      savedUntil: Number(window.__agy_plugin_settings_saved_until) || 0
    };
    if (state.savedUntil > Date.now()) scheduleSavedExpiry();

    function t() {
      return state.modules.i18n === false ? AGY_SETTINGS_STRINGS.en : AGY_SETTINGS_STRINGS.zh;
    }

    function esc(value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function moduleOn(key) {
      if (key === 'contextUsage' && !state.hasSqlite) return false;
      return state.modules[key] !== false;
    }

    function callBinding(name, payload, timeoutMs = 8000) {
      return new Promise((resolve) => {
        if (typeof window[name] !== 'function') {
          resolve(null);
          return;
        }
        const reqId = `agy-s-${Date.now()}-${++rpcSeq}`;
        const timer = setTimeout(() => {
          pending.delete(reqId);
          resolve(null);
        }, timeoutMs);
        pending.set(reqId, (res) => {
          clearTimeout(timer);
          pending.delete(reqId);
          resolve(res);
        });
        try {
          window[name](JSON.stringify({ reqId, ...payload }));
        } catch (e) {
          clearTimeout(timer);
          pending.delete(reqId);
          resolve(null);
        }
      });
    }

    window.__agy_on_settings_state = (reqId, res) => {
      const cb = pending.get(String(reqId || ''));
      if (cb) cb(res);
    };

    function applyRemote(res) {
      if (!res || res.ok !== true || !res.config) return false;
      const cfg = res.config;
      if (cfg.channel === 'auto' || cfg.channel === 'stable' || cfg.channel === 'insiders') {
        state.channel = cfg.channel;
      }
      if (cfg.modules && typeof cfg.modules === 'object') {
        state.modules = Object.assign({}, state.modules, cfg.modules);
        if (!state.hasSqlite) state.modules.contextUsage = false;
      }
      const limit = Number(cfg.contextLimit) > 0 ? Math.round(Number(cfg.contextLimit)) : 0;
      state.contextLimit = limit;
      state.limitMode = limit > 0 ? 'manual' : 'auto';
      if (Number(cfg.fallbackContextLimit) > 0) {
        state.fallbackContextLimit = Math.round(Number(cfg.fallbackContextLimit));
      }
      if (cfg.fonts && typeof cfg.fonts === 'object') {
        state.fonts = normalizeFonts(cfg.fonts);
        if (typeof window.__agy_apply_user_fonts === 'function') window.__agy_apply_user_fonts(state.fonts);
      }
      if (typeof cfg.updateRepo === 'string') state.updateRepo = cfg.updateRepo;
      if (res.installedFonts && typeof res.installedFonts === 'object') {
        state.installedFonts = {
          sans: Array.isArray(res.installedFonts.sans) ? res.installedFonts.sans : [],
          mono: Array.isArray(res.installedFonts.mono) ? res.installedFonts.mono : []
        };
        window.__agy_settings_fonts_cache = state.installedFonts;
      }
      if (res.meta) {
        if (typeof res.meta.configPath === 'string') state.configPath = res.meta.configPath;
        if (typeof res.meta.hasSqlite === 'boolean') state.hasSqlite = res.meta.hasSqlite;
        if (typeof res.meta.installDir === 'string') state.installDir = res.meta.installDir;
      }
      return true;
    }

    async function fetchState() {
      const res = await callBinding('__agyGetSettingsState', {});
      if (disposed) return;
      if (applyRemote(res)) {
        state.error = '';
      } else if (res && res.ok === false) {
        state.error = res.error || t().saveFailed;
      } else if (typeof window.__agyGetSettingsState !== 'function') {
        state.error = t().backendMissing;
      }
      renderPane();
    }

    function scheduleSavedExpiry() {
      if (savedTimer) clearTimeout(savedTimer);
      const left = state.savedUntil - Date.now();
      if (left <= 0) return;
      savedTimer = setTimeout(() => {
        savedTimer = null;
        if (!disposed) renderPane();
      }, left + 40);
    }

    async function commitPatch(patch) {
      state.saving = true;
      state.error = '';
      if (patch.fonts) applyFontsNow();
      renderPane();
      const res = await callBinding('__agyUpdateSettings', { patch });
      state.saving = false;
      if (!disposed) {
        if (res && res.ok === false) {
          state.error = res.error || t().saveFailed;
        } else if (res) {
          applyRemote(res);
          state.savedUntil = Date.now() + 1800;
          window.__agy_plugin_settings_saved_until = state.savedUntil;
          scheduleSavedExpiry();
        } else {
          state.error = t().backendMissing;
        }
        renderPane();
      }
    }

    function switchRow(label, desc, mod, { disabled = false, note = '' } = {}) {
      const id = `agy-s-sw-${mod}`;
      return (
        '<div class="agy-s-row"><div class="agy-s-row-main">' +
        '<div class="agy-s-row-info"><label class="agy-s-row-label" for="' +
        id +
        '">' +
        esc(label) +
        '</label><div class="agy-s-row-desc">' +
        esc(desc) +
        (note ? '<br><span class="agy-s-row-note">' + esc(note) + '</span>' : '') +
        '</div></div>' +
        '<input id="' +
        id +
        '" class="agy-s-switch" type="checkbox" role="switch" data-mod="' +
        mod +
        '" aria-label="' +
        esc(label) +
        '"' +
        (moduleOn(mod) ? ' checked' : '') +
        (disabled ? ' disabled' : '') +
        ' />' +
        '</div></div>'
      );
    }

    function seg(field, value, options) {
      return (
        '<div class="agy-s-seg" role="group">' +
        options
          .map(
            (opt) =>
              '<button type="button" class="agy-s-seg-btn" data-field="' +
              esc(field) +
              '" data-value="' +
              esc(opt.value) +
              '" aria-pressed="' +
              (value === opt.value ? 'true' : 'false') +
              '">' +
              esc(opt.label) +
              '</button>'
          )
          .join('') +
        '</div>'
      );
    }

    function limitModeSeg() {
      return (
        '<div class="agy-s-seg" role="group">' +
        '<button type="button" class="agy-s-seg-btn" data-limit-mode="auto" aria-pressed="' +
        (state.limitMode === 'auto' ? 'true' : 'false') +
        '">' +
        esc(t().limitAuto) +
        '</button>' +
        '<button type="button" class="agy-s-seg-btn" data-limit-mode="manual" aria-pressed="' +
        (state.limitMode === 'manual' ? 'true' : 'false') +
        '">' +
        esc(t().limitManual) +
        '</button>' +
        '</div>'
      );
    }

    function numberRow(label, desc, field, value, placeholder) {
      return (
        '<div class="agy-s-row"><div class="agy-s-row-main">' +
        '<div class="agy-s-row-info"><label class="agy-s-row-label" for="agy-s-num-' +
        field +
        '">' +
        esc(label) +
        '</label><div class="agy-s-row-desc">' +
        esc(desc) +
        '</div></div>' +
        '<div class="agy-s-num-wrap"><input id="agy-s-num-' +
        field +
        '" class="agy-s-num" type="number" min="1000" max="10000000" step="1000" data-num="' +
        field +
        '" value="' +
        esc(value) +
        '" placeholder="' +
        esc(placeholder) +
        '" aria-label="' +
        esc(label) +
        '" /><span class="agy-s-num-unit">' +
        esc(t().tokens) +
        '</span></div>' +
        '</div></div>'
      );
    }

    function staticRow(label, value, mono = false) {
      return (
        '<div class="agy-s-row"><div class="agy-s-row-main">' +
        '<div class="agy-s-row-info"><div class="agy-s-row-label">' +
        esc(label) +
        '</div></div>' +
        '<div class="agy-s-row-value' +
        (mono ? ' agy-s-mono' : '') +
        '">' +
        esc(value) +
        '</div></div></div>'
      );
    }

    function fontModeSeg() {
      return (
        '<div class="agy-s-seg" role="group">' +
        '<button type="button" class="agy-s-seg-btn" data-font-mode="global" aria-pressed="' +
        (state.fonts.mode === 'global' ? 'true' : 'false') +
        '">' +
        esc(t().fontModeGlobal) +
        '</button>' +
        '<button type="button" class="agy-s-seg-btn" data-font-mode="split" aria-pressed="' +
        (state.fonts.mode === 'split' ? 'true' : 'false') +
        '">' +
        esc(t().fontModeSplit) +
        '</button>' +
        '</div>'
      );
    }

    function fontRow(label, slot, value, isMono) {
      const list = isMono ? state.installedFonts.mono : state.installedFonts.sans;
      const options = [`<option value="">${esc(t().fontDefault)}</option>`];
      const seen = new Set(['']);
      for (const name of list) {
        if (!name || seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());
        options.push(`<option value="${esc(name)}"${name === value ? ' selected' : ''}>${esc(name)}</option>`);
      }
      if (value && !seen.has(value.toLowerCase())) {
        options.push(`<option value="${esc(value)}" selected>${esc(value)}</option>`);
      }
      return (
        '<div class="agy-s-row"><div class="agy-s-row-main">' +
        '<div class="agy-s-row-info"><label class="agy-s-row-label" for="agy-s-font-' +
        slot +
        '">' +
        esc(label) +
        '</label></div>' +
        '<select id="agy-s-font-' +
        slot +
        '" class="agy-s-select" data-font-slot="' +
        slot +
        '" aria-label="' +
        esc(label) +
        '">' +
        options.join('') +
        '</select>' +
        '</div></div>'
      );
    }

    function persistUpdateState() {
      window.__agy_settings_update_cache = Object.assign({}, state.update);
    }

    function getUpdateStatusText() {
      const s = t();
      const u = state.update || {};
      if (u.phase === 'checking') return s.updateChecking;
      if (u.phase === 'applying') return s.updateApplying;
      if (u.phase === 'reloading') return s.reloadPlugin + '…';
      if (u.error) return `${s.updateError}: ${u.error}`;
      if (u.status === 'not_configured') return s.updateNotConfigured;
      if (u.status === 'update_available') {
        return `${s.updateAvailable} v${u.latestVersion || ''}${u.changedCount ? ` · ${u.changedCount} ${s.updateChanges}` : ''}`;
      }
      if (u.status === 'main_diff') return `${s.updateMainDiff} · ${u.changedCount || 0} ${s.updateChanges}`;
      if (u.status === 'up_to_date') return s.updateUpToDate;
      if (u.status === 'ahead') return s.updateAhead;
      if (u.status === 'applied') return s.updateApplied;
      if (u.status === 'error') return `${s.updateError}: ${u.error || ''}`;
      return state.updateRepo ? s.updateIdle : s.updateNotConfigured;
    }

    function updateStatusTone() {
      const u = state.update || {};
      if (u.phase === 'checking' || u.phase === 'applying' || u.phase === 'reloading') return 'busy';
      if (u.error || u.status === 'error') return 'error';
      if (u.status === 'update_available' || u.status === 'main_diff') return 'warn';
      if (u.status === 'up_to_date' || u.status === 'applied') return 'ok';
      return 'muted';
    }

    async function checkUpdateNow() {
      const input = document.getElementById('agy-s-update-repo');
      if (input) state.updateRepo = String(input.value || '').trim();
      if (!state.updateRepo) {
        state.update = { phase: 'done', status: 'not_configured', error: '', updateAvailable: false, canSyncMain: false, changedCount: 0 };
        persistUpdateState();
        renderPane();
        return;
      }
      state.update = Object.assign({}, state.update, { phase: 'checking', error: '' });
      persistUpdateState();
      renderPane();
      const res = await callBinding('__agyCheckUpdate', { repo: state.updateRepo }, 20000);
      if (disposed) return;
      state.update = res
        ? Object.assign({ phase: 'done', error: '' }, res)
        : {
            phase: 'done',
            status: 'error',
            error: t().backendMissing,
            updateAvailable: false,
            canSyncMain: false,
            changedCount: 0
          };
      persistUpdateState();
      renderPane();
    }

    function confirmUpdate() {
      try {
        return typeof window.confirm === 'function' ? window.confirm(t().updateConfirm) : true;
      } catch (e) {
        return true;
      }
    }

    async function applyUpdateNow() {
      const input = document.getElementById('agy-s-update-repo');
      if (input) state.updateRepo = String(input.value || '').trim();
      const canApply = Boolean(state.updateRepo && (state.update.updateAvailable || state.update.canSyncMain));
      if (!canApply || !confirmUpdate()) return;
      state.update = Object.assign({}, state.update, { phase: 'applying', error: '' });
      persistUpdateState();
      renderPane();
      const res = await callBinding(
        '__agyApplyUpdate',
        { repo: state.updateRepo, ref: state.update.targetRef || 'main' },
        120000
      );
      if (disposed) return;
      if (!res) {
        state.update = Object.assign({}, state.update, {
          phase: 'done',
          status: 'error',
          error: t().backendMissing
        });
      } else if (!res.ok) {
        state.update = Object.assign({}, state.update, {
          phase: 'done',
          status: 'error',
          error: res.error || t().updateError
        });
      } else {
        state.update = Object.assign({}, state.update, {
          phase: 'applied',
          status: 'applied',
          latestVersion: res.version || state.update.latestVersion,
          updateAvailable: false,
          canSyncMain: false,
          changedCount: 0,
          error: ''
        });
      }
      persistUpdateState();
      renderPane();
    }

    async function reloadPluginNow() {
      state.update = Object.assign({}, state.update, { phase: 'reloading', error: '' });
      persistUpdateState();
      renderPane();
      const res = await callBinding('__agyReload', {}, 15000);
      if (disposed) return;
      state.update = Object.assign({}, state.update, {
        phase: 'done',
        error: res && res.ok ? '' : t().backendMissing
      });
      persistUpdateState();
      renderPane();
    }

    function renderPane() {
      const pane = document.getElementById('agy-settings-pane');
      if (!pane) return;
      const s = t();
      const scrollTop = pane.scrollTop;
      const showSaved = state.savedUntil > Date.now();
      const badge = state.saving
        ? '<span class="agy-s-badge" data-tone="saving">' + esc(s.saving) + '</span>'
        : state.error
          ? '<span class="agy-s-badge" data-tone="error">' + esc(s.saveFailed) + '</span>'
          : showSaved
            ? '<span class="agy-s-badge">' + esc(s.saved) + '</span>'
            : '';
      const limitControl =
        state.limitMode === 'manual'
          ? '<div class="agy-s-num-wrap"><input class="agy-s-num" type="number" min="1000" max="10000000" step="1000" data-num="contextLimit" value="' +
            esc(state.contextLimit || '') +
            '" placeholder="' +
            esc(s.limitPlaceholder) +
            '" aria-label="' +
            esc(s.limitLabel) +
            '" /><span class="agy-s-num-unit">' +
            esc(s.tokens) +
            '</span></div>'
          : limitModeSeg();
      const limitModeRow =
        '<div class="agy-s-row"><div class="agy-s-row-main">' +
        '<div class="agy-s-row-info"><div class="agy-s-row-label">' +
        esc(s.limitLabel) +
        '</div><div class="agy-s-row-desc">' +
        esc(s.limitDesc) +
        '</div></div>' +
        (state.limitMode === 'manual'
          ? '<div class="agy-s-row-stack">' + limitModeSeg() + limitControl + '</div>'
          : limitControl) +
        '</div></div>';
      const fontListsEmpty =
        state.installedFonts.sans.length === 0 && state.installedFonts.mono.length === 0;
      const fontRowsHtml =
        state.fonts.mode === 'global'
          ? fontRow(s.fontGlobal, 'global', state.fonts.global, false)
          : fontRow(s.fontUi, 'ui', state.fonts.ui, false) +
            fontRow(s.fontChat, 'chat', state.fonts.chat, false) +
            fontRow(s.fontCode, 'code', state.fonts.code, true);
      const updateBusy =
        state.update.phase === 'checking' || state.update.phase === 'applying' || state.update.phase === 'reloading';
      const canApplyUpdate = Boolean(
        state.updateRepo && (state.update.updateAvailable || state.update.canSyncMain) && !updateBusy
      );
      const releaseUrl =
        state.update.releaseUrl ||
        (state.updateRepo ? `https://github.com/${state.updateRepo}/releases` : '');
      const updateSectionHtml =
        '<section><div class="agy-s-section-head"><span class="agy-s-section-title">' +
        esc(s.secUpdate) +
        '</span></div><div class="agy-s-card">' +
        staticRow(s.versionLabel, 'v' + shortVersion, true) +
        '<div class="agy-s-row"><div class="agy-s-row-main">' +
        '<div class="agy-s-row-info"><label class="agy-s-row-label" for="agy-s-update-repo">' +
        esc(s.updateRepoLabel) +
        '</label><div class="agy-s-row-desc">' +
        esc(s.updateRepoDesc) +
        '</div></div>' +
        '<input id="agy-s-update-repo" class="agy-s-text" type="text" data-update-repo value="' +
        esc(state.updateRepo) +
        '" placeholder="' +
        esc(s.updateRepoPlaceholder) +
        '" aria-label="' +
        esc(s.updateRepoLabel) +
        '" spellcheck="false" autocomplete="off" />' +
        '</div></div>' +
        '<div class="agy-s-row"><div class="agy-s-row-main">' +
        '<div class="agy-s-row-info"><div class="agy-s-row-label">' +
        esc(s.updateStatusLabel) +
        '</div></div>' +
        '<span class="agy-s-update-status" data-tone="' +
        esc(updateStatusTone()) +
        '">' +
        esc(getUpdateStatusText()) +
        '</span>' +
        '</div></div>' +
        '<div class="agy-s-row agy-s-update-actions">' +
        '<button type="button" class="agy-s-btn" data-action="check-update"' +
        (updateBusy ? ' disabled' : '') +
        '>' +
        esc(s.checkUpdate) +
        '</button>' +
        '<button type="button" class="agy-s-btn" data-action="apply-update"' +
        (canApplyUpdate ? '' : ' disabled') +
        '>' +
        esc(s.applyUpdate) +
        '</button>' +
        '<button type="button" class="agy-s-link-btn" data-action="reload-plugin">' +
        esc(s.reloadPlugin) +
        '</button>' +
        (releaseUrl
          ? '<a class="agy-s-link-btn" href="' +
            esc(releaseUrl) +
            '" target="_blank" rel="noopener noreferrer">' +
            esc(s.updateRelease) +
            '</a>'
          : '') +
        '</div>' +
        '</div></section>';

      pane.innerHTML =
        '<div class="agy-s-header">' +
        '<div class="agy-s-title-row">' +
        '<div class="agy-s-title-left"><h2 class="agy-s-title">' +
        esc(s.pageTitle) +
        '</h2><span class="agy-s-ver">v' +
        esc(shortVersion) +
        '</span>' +
        badge +
        '</div>' +
        '<button type="button" class="agy-s-icon-btn" data-action="refresh" aria-label="' +
        esc(s.refresh) +
        '">' +
        '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.67M13.5 2.5v2.8h-2.8"/></svg>' +
        '</button>' +
        '</div>' +
        '<p class="agy-s-subtitle">' +
        esc(s.subtitle) +
        '</p>' +
        (state.error
          ? '<p class="agy-s-error" role="alert">' + esc(state.error) + '</p>'
          : '') +
        '</div>' +
        '<div class="agy-s-sections">' +
        '<section><div class="agy-s-section-head"><span class="agy-s-section-title">' +
        esc(s.secCore) +
        '</span></div><div class="agy-s-card">' +
        switchRow(s.modI18n, s.modI18nDesc, 'i18n') +
        switchRow(s.modContext, s.modContextDesc, 'contextUsage', {
          disabled: !state.hasSqlite,
          note: state.hasSqlite ? '' : s.contextUnavailable
        }) +
        switchRow(s.modNavigator, s.modNavigatorDesc, 'navigator') +
        switchRow(s.modEffort, s.modEffortDesc, 'effortSlider') +
        switchRow(s.modPets, s.modPetsDesc, 'pixelPets') +
        switchRow(s.modFileMenu, s.modFileMenuDesc, 'fileMenu') +
        switchRow(s.modTaskCard, s.modTaskCardDesc, 'taskProgress') +
        switchRow(s.modAuto, s.modAutoDesc, 'cdpAutoRelaunch') +
        '</div></section>' +
        '<section><div class="agy-s-section-head"><span class="agy-s-section-title">' +
        esc(s.secContext) +
        '</span></div><div class="agy-s-card">' +
        limitModeRow +
        numberRow(s.fallbackLabel, s.fallbackDesc, 'fallbackContextLimit', state.fallbackContextLimit, '512000') +
        '</div></section>' +
        '<section><div class="agy-s-section-head"><span class="agy-s-section-title">' +
        esc(s.secFonts) +
        '</span></div><div class="agy-s-card">' +
        '<div class="agy-s-row"><div class="agy-s-row-main">' +
        '<div class="agy-s-row-info"><div class="agy-s-row-label">' +
        esc(s.secFonts) +
        '</div><div class="agy-s-row-desc">' +
        esc(s.fontDesc) +
        '</div></div>' +
        fontModeSeg() +
        '</div></div>' +
        fontRowsHtml +
        (fontListsEmpty
          ? '<div class="agy-s-row agy-s-font-note">' + esc(s.fontsEmpty) + '</div>'
          : '') +
        '<div class="agy-s-row agy-s-font-actions"><button type="button" class="agy-s-link-btn" data-action="font-reset">' +
        esc(s.fontReset) +
        '</button></div>' +
        '</div></section>' +
        '<section><div class="agy-s-section-head"><span class="agy-s-section-title">' +
        esc(s.secChannel) +
        '</span></div><div class="agy-s-card"><div class="agy-s-row"><div class="agy-s-row-main">' +
        '<div class="agy-s-row-info"><div class="agy-s-row-label">' +
        esc(s.secChannel) +
        '</div><div class="agy-s-row-desc">' +
        esc(s.channelDesc) +
        '</div></div>' +
        seg('channel', state.channel, [
          { value: 'auto', label: s.chAuto },
          { value: 'stable', label: s.chStable },
          { value: 'insiders', label: s.chInsiders }
        ]) +
        '</div></div></div></section>' +
        updateSectionHtml +
        '<section><div class="agy-s-section-head"><span class="agy-s-section-title">' +
        esc(s.secAbout) +
        '</span></div><div class="agy-s-card">' +
        staticRow(s.configLabel, state.configPath || 'user/config.json', true) +
        staticRow(s.sourceLabel, s.sourceValue) +
        staticRow(s.sqliteLabel, state.hasSqlite ? s.sqliteOn : s.sqliteOff) +
        '</div></section>' +
        '</div>';
      pane.scrollTop = scrollTop;
    }

    function parseLimit(input, allowZero = false) {
      const raw = String(input.value || '').trim();
      if (!raw) return allowZero ? 0 : null;
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1000 || n > 10000000) return null;
      return n;
    }

    function bindPaneEvents(pane) {
      pane.addEventListener('change', (ev) => {
        const target = ev.target;
        if (!target || !target.closest) return;
        const sw = target.closest('input[data-mod]');
        if (sw) {
          const key = sw.getAttribute('data-mod');
          if (!key) return;
          state.modules[key] = Boolean(sw.checked);
          renderPane();
          commitPatch({ modules: { [key]: Boolean(sw.checked) } });
          return;
        }
        const repoInput = target.closest('input[data-update-repo]');
        if (repoInput) {
          state.updateRepo = String(repoInput.value || '').trim();
          state.update = {
            phase: 'idle',
            status: 'idle',
            error: '',
            updateAvailable: false,
            canSyncMain: false,
            changedCount: 0
          };
          persistUpdateState();
          renderPane();
          commitPatch({ updateRepo: state.updateRepo });
          return;
        }
        const fontSel = target.closest('select[data-font-slot]');
        if (fontSel) {
          const slot = fontSel.getAttribute('data-font-slot');
          if (!slot) return;
          state.fonts[slot] = String(fontSel.value || '');
          applyFontsNow();
          commitPatch({ fonts: { [slot]: state.fonts[slot] } });
          return;
        }
        const num = target.closest('input[data-num]');
        if (num) {
          const field = num.getAttribute('data-num');
          const value = parseLimit(num, field === 'contextLimit');
          if (value === null) {
            num.setAttribute('data-invalid', '1');
            num.title = t().invalidLimit;
            return;
          }
          num.removeAttribute('data-invalid');
          num.removeAttribute('title');
          if (field === 'contextLimit') {
            state.contextLimit = value;
            state.limitMode = value > 0 ? 'manual' : 'auto';
          } else if (field === 'fallbackContextLimit') {
            state.fallbackContextLimit = value;
          }
          commitPatch({ [field]: value });
        }
      });

      pane.addEventListener('input', (ev) => {
        const num = ev.target && ev.target.closest ? ev.target.closest('input[data-num]') : null;
        if (!num) return;
        num.removeAttribute('data-invalid');
        num.removeAttribute('title');
      });

      pane.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter') return;
        const num = ev.target && ev.target.closest ? ev.target.closest('input[data-num]') : null;
        if (num) {
          ev.preventDefault();
          num.blur();
        }
      });

      pane.addEventListener('click', (ev) => {
        const target = ev.target;
        if (!target || !target.closest) return;
        const refresh = target.closest('[data-action="refresh"]');
        if (refresh) {
          ev.preventDefault();
          fetchState();
          return;
        }
        const checkUpdate = target.closest('[data-action="check-update"]');
        if (checkUpdate) {
          ev.preventDefault();
          checkUpdateNow();
          return;
        }
        const applyUpdate = target.closest('[data-action="apply-update"]');
        if (applyUpdate) {
          ev.preventDefault();
          applyUpdateNow();
          return;
        }
        const reloadPlugin = target.closest('[data-action="reload-plugin"]');
        if (reloadPlugin) {
          ev.preventDefault();
          reloadPluginNow();
          return;
        }
        const fontMode = target.closest('[data-font-mode]');
        if (fontMode) {
          const mode = fontMode.getAttribute('data-font-mode');
          if (mode === 'global' || mode === 'split') {
            state.fonts.mode = mode;
            applyFontsNow();
            renderPane();
            commitPatch({ fonts: { mode } });
          }
          return;
        }
        const fontReset = target.closest('[data-action="font-reset"]');
        if (fontReset) {
          ev.preventDefault();
          state.fonts = { mode: state.fonts.mode, global: '', ui: '', chat: '', code: '' };
          applyFontsNow();
          renderPane();
          commitPatch({ fonts: { global: '', ui: '', chat: '', code: '' } });
          return;
        }
        const modeBtn = target.closest('[data-limit-mode]');
        if (modeBtn) {
          const mode = modeBtn.getAttribute('data-limit-mode');
          if (mode === 'auto') {
            state.limitMode = 'auto';
            state.contextLimit = 0;
            renderPane();
            commitPatch({ contextLimit: 0 });
          } else if (mode === 'manual') {
            state.limitMode = 'manual';
            renderPane();
            const input = pane.querySelector('input[data-num="contextLimit"]');
            if (input) {
              input.focus();
              try {
                input.select();
              } catch (e) {}
            }
          }
          return;
        }
        const segBtn = target.closest('.agy-s-seg-btn[data-field]');
        if (segBtn) {
          const field = segBtn.getAttribute('data-field');
          const value = segBtn.getAttribute('data-value');
          if (!field || !value) return;
          if (field === 'channel') {
            state.channel = value;
            renderPane();
            commitPatch({ channel: value });
          }
        }
      });
    }

    function setTabOpen(open) {
      window.__agy_plugin_settings_tab_open = Boolean(open);
      if (activeDlg) {
        if (open) activeDlg.setAttribute('data-agy-plugin-settings-open', '1');
        else activeDlg.removeAttribute('data-agy-plugin-settings-open');
      }
      if (open) {
        renderPane();
        fetchState();
      }
    }

    function tryMount() {
      if (disposed) return;
      const sidebar = document.querySelector('[data-testid="settings-sidebar"]');
      const dlg = sidebar
        ? sidebar.closest('.settings-modal-container') || sidebar.closest('[role="dialog"]')
        : null;
      if (!dlg || !sidebar) {
        if (activeDlg) {
          activeDlg = null;
          if (activeSidebar && boundSidebarClick) {
            try {
              activeSidebar.removeEventListener('click', boundSidebarClick, true);
            } catch (e) {}
          }
          activeSidebar = null;
          boundSidebarClick = null;
          window.__agy_plugin_settings_tab_open = false;
          setTabOpen(false);
        }
        return;
      }

      const listRoot = sidebar.firstElementChild;
      const firstNavGroup =
        listRoot &&
        (Array.from(listRoot.children).find(
          (el) => el.querySelector && el.querySelector('[data-testid^="settings-nav-item-"]')
        ) ||
          listRoot.children[1]);
      const splitRow =
        sidebar.closest('.relative.flex.w-full.h-full') || dlg.querySelector('.relative.flex.w-full.h-full');
      const rightPane = splitRow && splitRow.children && splitRow.children[1];
      if (!firstNavGroup || !rightPane) return;

      const justMounted = activeDlg !== dlg;
      activeDlg = dlg;
      rightPane.setAttribute('data-agy-settings-right-pane', '1');

      if (activeSidebar !== sidebar) {
        if (activeSidebar && boundSidebarClick) {
          try {
            activeSidebar.removeEventListener('click', boundSidebarClick, true);
          } catch (e) {}
        }
        activeSidebar = sidebar;
        boundSidebarClick = (ev) => {
          const btn = ev.target && ev.target.closest ? ev.target.closest('button') : null;
          if (btn && btn.id !== 'agy-settings-nav-btn' && window.__agy_plugin_settings_tab_open) {
            setTabOpen(false);
          }
        };
        sidebar.addEventListener('click', boundSidebarClick, true);
      }

      let divider = document.getElementById('agy-settings-nav-divider');
      if (!divider) {
        divider = document.createElement('div');
        divider.id = 'agy-settings-nav-divider';
      }
      if (divider.parentElement !== firstNavGroup) firstNavGroup.appendChild(divider);

      let navWrap = document.getElementById('agy-settings-nav-wrap');
      if (!navWrap) {
        navWrap = document.createElement('div');
        navWrap.id = 'agy-settings-nav-wrap';
        const btn = document.createElement('button');
        btn.id = 'agy-settings-nav-btn';
        btn.type = 'button';
        btn.setAttribute('data-testid', 'settings-nav-item-AgyPlugin');
        btn.innerHTML =
          '<span class="agy-s-nav-left">' +
          '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.5"></circle><path d="M8 2.5a5.5 5.5 0 0 0 0 11Z" fill="currentColor" stroke="none"></path></svg>' +
          '<span class="agy-s-nav-label"></span></span>' +
          '<span class="agy-s-nav-ver"></span>';
        btn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          setTabOpen(true);
        });
        navWrap.appendChild(btn);
      }
      if (navWrap.parentElement !== firstNavGroup) firstNavGroup.appendChild(navWrap);

      let pane = document.getElementById('agy-settings-pane');
      let paneCreated = false;
      if (!pane) {
        pane = document.createElement('div');
        pane.id = 'agy-settings-pane';
        bindPaneEvents(pane);
        paneCreated = true;
      }
      if (pane.parentElement !== rightPane) rightPane.appendChild(pane);

      const label = document.querySelector('#agy-settings-nav-btn .agy-s-nav-label');
      if (label) label.textContent = t().navTitle;
      const ver = document.querySelector('#agy-settings-nav-btn .agy-s-nav-ver');
      if (ver) ver.textContent = 'v' + shortVersion;

      const tabOpen = Boolean(window.__agy_plugin_settings_tab_open);
      const tabVisible = Boolean(activeDlg.getAttribute('data-agy-plugin-settings-open'));
      if (justMounted || paneCreated) {
        renderPane();
        if (tabOpen) setTabOpen(true);
      } else if (tabOpen && !tabVisible) {
        setTabOpen(true);
      }
    }

    function scheduleScan(delayMs = 100) {
      if (disposed || scanTimer) return;
      scanTimer = setTimeout(() => {
        scanTimer = null;
        tryMount();
      }, delayMs);
    }

    const observer =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            const navOk = document.getElementById('agy-settings-nav-wrap');
            const paneOk = document.getElementById('agy-settings-pane');
            if (
              document.querySelector('[data-testid="settings-sidebar"]') ||
              (activeDlg && (!navOk || !navOk.isConnected || !paneOk || !paneOk.isConnected))
            ) {
              scheduleScan(80);
            }
          })
        : null;
    if (observer && document.body) observer.observe(document.body, { childList: true, subtree: true });

    watchdogTimer = setInterval(() => {
      if (disposed) return;
      if (document.querySelector('[data-testid="settings-sidebar"]')) tryMount();
    }, 2000);

    tryMount();

    window.__agy_settings_dispose = () => {
      disposed = true;
      if (scanTimer) clearTimeout(scanTimer);
      if (watchdogTimer) clearInterval(watchdogTimer);
      if (savedTimer) clearTimeout(savedTimer);
      pending.clear();
      if (observer) observer.disconnect();
      if (activeSidebar && boundSidebarClick) {
        try {
          activeSidebar.removeEventListener('click', boundSidebarClick, true);
        } catch (e) {}
      }
      agySettingsCleanupDom();
      if (window.__agy_on_settings_state) window.__agy_on_settings_state = null;
    };
  }

  function agySettingsDispose() {
    if (typeof window.__agy_settings_dispose === 'function') {
      try {
        window.__agy_settings_dispose();
      } catch (e) {}
    }
    window.__agy_settings_dispose = null;
  }
