/**
 * agy-plugin 注入运行时
 * Part 00: 引导、重复注入清理，以及汉化引擎需要的闭包变量。
 */
((boot) => {
  const IS_SWARM_PLUGIN_FRAME = Boolean(
    window.top !== window &&
      window.location &&
      window.location.protocol === 'plugin:' &&
      /^swarm--/i.test(window.location.hostname || '')
  );
  if (window.top !== window && !IS_SWARM_PLUGIN_FRAME) return;
  if (!boot || typeof boot !== 'object') return;

  const PATCH_VERSION = boot.version || '0.1.0';
  const ENABLED = boot.enabled !== false;
  const CSS_TEXT = boot.cssText || '';
  const MODULES = Object.assign(
    {
      i18n: true,
      contextUsage: true,
      navigator: true,
      effortSlider: true,
      pixelPets: true,
      fileMenu: true,
      taskProgress: true,
      cdpAutoRelaunch: true
    },
    boot.modules || {}
  );
  const USER_FONTS = boot.fonts && typeof boot.fonts === 'object' ? boot.fonts : {};
  const DEFAULT_EXCLUDE_I18N =
    'code, pre, kbd, samp, textarea, input, style, script, noscript, [contenteditable="true"], [data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .monaco-editor, .monaco-diff-editor, .xterm, [class*="onyx-key"], .prose, .markdown, [class*="chat-message"], [class*="group/file-title"], [data-testid="conversation-row-sidebar"] a[href^="/c/"], [data-testid="conversation-row-sidebar"] span.truncate, [data-testid="conversation-row-history"] a[href^="/c/"], [data-testid="conversation-row-history"] span.truncate, [data-testid="conversation-navigator-turn"], .ag-context-ring, .agy-speed-badge, #ag-context-ring-tooltip, #agy-speed-tooltip, .agy-turn-nav, #agy-turn-nav-card, .agy-ctxov, .ces-ag-section, .ces-inline, .ces-root, .ces-set, .ces-update-toast, #agy-pixel-pets, #agy-settings-nav-wrap, #agy-settings-pane, .agy-file-menu, .agy-file-toast, #agy-task-card';
  const SELECTORS = Object.assign(
    {
      inputBoxId: 'antigravity.agentSidePanelInputBox',
      branchPillInBox:
        '[data-testid="branch-pill-trigger"], [data-testid="project-branch-picker"], [data-testid="project-selector-trigger"], [data-testid="location-selector-trigger"], [aria-label^="Select project"], [aria-label^="选择项目"]',
      homeGreeting: '[data-testid="home-greeting"], [data-testid="home-splash-content"]',
      excludeI18n: DEFAULT_EXCLUDE_I18N
    },
    boot.selectors || {}
  );

  if (Array.isArray(window.__ag_cleanup_fns) && window.__ag_cleanup_fns.length > 0) {
    const prevCleanups = window.__ag_cleanup_fns.splice(0, window.__ag_cleanup_fns.length);
    for (let i = 0; i < prevCleanups.length; i++) {
      try {
        if (typeof prevCleanups[i] === 'function') prevCleanups[i]();
      } catch (e) {}
    }
  }
  window.__ag_cleanup_fns = [];
  if (window.__ag_dcl_handler) {
    try {
      window.removeEventListener('DOMContentLoaded', window.__ag_dcl_handler);
    } catch (e) {}
    window.__ag_dcl_handler = null;
  }

  if (!window.__ag_orig_text_map) window.__ag_orig_text_map = new WeakMap();
  const origTextMap = window.__ag_orig_text_map;

  const headTarget = document.head || document.getElementsByTagName('head')[0] || document.documentElement;
  let pluginStyle = document.getElementById('agy-plugin-style');
  if (!pluginStyle) {
    pluginStyle = document.createElement('style');
    pluginStyle.id = 'agy-plugin-style';
    if (headTarget) headTarget.appendChild(pluginStyle);
  }
  if (pluginStyle && pluginStyle.textContent !== CSS_TEXT) {
    pluginStyle.textContent = CSS_TEXT || '/* agy-plugin active */';
  }
  const detectedOs =
    boot.platform || (/Win/i.test(navigator.platform || '') ? 'win32' : /Mac/i.test(navigator.platform || '') ? 'darwin' : 'linux');
  try {
    document.documentElement.setAttribute('data-ag-os', detectedOs);
  } catch (e) {}

  const AG_GENERIC_FONT_KEYWORDS = new Set([
    'serif',
    'sans-serif',
    'monospace',
    'cursive',
    'fantasy',
    'system-ui',
    'ui-serif',
    'ui-sans-serif',
    'ui-monospace',
    'ui-rounded',
    'emoji',
    'math',
    'fangsong',
    'inherit',
    'initial',
    'revert',
    'revert-layer',
    'unset'
  ]);
  const AG_DEFAULT_SANS_STACK =
    '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", system-ui, sans-serif';
  const AG_DEFAULT_MONO_STACK =
    '"SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "PingFang SC", monospace';

  function agBuildFontStack(rawName, kind) {
    const parts = String(rawName || '')
      .split(',')
      .map((name) => {
        const trimmed = name.trim();
        if (!trimmed) return '';
        const lower = trimmed.toLowerCase();
        if (AG_GENERIC_FONT_KEYWORDS.has(lower)) return lower;
        const safe = trimmed.replace(/["']/g, '');
        if (!safe) return '';
        return /\s|[^a-zA-Z0-9_-]/.test(safe) ? `"${safe}"` : safe;
      })
      .filter(Boolean);
    if (parts.length === 0) return '';
    return `${parts.join(', ')}, ${kind === 'mono' ? AG_DEFAULT_MONO_STACK : AG_DEFAULT_SANS_STACK}`;
  }

  function agBuildUserFontsCss(fontsCfg) {
    const cfg = fontsCfg && typeof fontsCfg === 'object' ? fontsCfg : {};
    const mode = cfg.mode === 'split' ? 'split' : 'global';
    const uiStack = mode === 'split' ? agBuildFontStack(cfg.ui, 'sans') : agBuildFontStack(cfg.global, 'sans');
    const chatStack = mode === 'split' ? agBuildFontStack(cfg.chat, 'sans') : uiStack;
    const codeStack = mode === 'split' ? agBuildFontStack(cfg.code, 'mono') : '';
    if (!uiStack && !chatStack && !codeStack) return '';

    const blocks = [];
    if (uiStack) {
      blocks.push(
        `html[data-ag-os], html[data-ag-os] body, html[data-ag-os] body[data-agy-theme], html[data-ag-os] body[data-agy-theme] :where(.font-sans), html[data-ag-os] body[data-agy-font], html[data-ag-os] body[data-agy-font="google-sans"], html[data-ag-os] body[data-agy-font="inter"], html[data-ag-os] body[data-agy-font] :where(.font-sans) { --font-sans: ${uiStack} !important; --vscode-font-family: ${uiStack} !important; --default-font-family: ${uiStack} !important; }`,
        `html[data-ag-os] body, html[data-ag-os] body[data-agy-font], html[data-ag-os] :is(button:not(.context-scope-mention button), select, nav, header, aside, [role="dialog"], [role="dialog"] :is(input, textarea), [role="menu"], [role="listbox"], #agy-settings-pane, #agy-settings-nav-wrap) { font-family: ${uiStack} !important; }`
      );
    }
    const effectiveChatStack = chatStack || (mode === 'split' && uiStack ? AG_DEFAULT_SANS_STACK : '');
    if (effectiveChatStack) {
      blocks.push(
        `html[data-ag-os], html[data-ag-os] body { --ag-chat-font: ${effectiveChatStack} !important; }`,
        `html[data-ag-os] :is([data-markdown-root], [data-markdown-root] :is(p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th, a, strong, em, del, s, mark, sub, sup, summary, dd, dt, bdi, .context-scope-mention, .context-scope-mention button, .context-scope-mention span):not(code):not(pre):not(pre *):not(.font-mono):not(.codicon):not(.google-symbols), [data-testid="user-message-content"], [data-testid="user-message-content"] :is(p, span, div):not(code):not(pre):not(pre *):not(.codicon):not(.google-symbols), .agy-user-bubble, .agy-user-bubble :is(p, span, div):not(code):not(pre):not(pre *):not(.codicon):not(.google-symbols), .prose, .prose :is(p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th):not(code):not(pre):not(pre *), .markdown, [data-lexical-editor="true"], [data-lexical-editor="true"] :is(p, span, div), [id="${SELECTORS.inputBoxId}"] div:has(> [data-lexical-editor="true"]) > p.pointer-events-none) { font-family: ${effectiveChatStack} !important; }`
      );
    }
    if (codeStack) {
      blocks.push(
        `html[data-ag-os], html[data-ag-os] body, html[data-ag-os] body[data-agy-theme] :where(.font-mono), html[data-ag-os] body[data-agy-font] :where(.font-mono) { --font-mono: ${codeStack} !important; --editor-font-family: ${codeStack} !important; --vscode-editor-font-family: ${codeStack} !important; --default-mono-font-family: ${codeStack} !important; }`,
        `html[data-ag-os] :is(code, pre, kbd, samp, .font-mono, .code-block, .code-block *, [class*="language-"], .monaco-editor, .monaco-editor .view-lines, .cm-editor, .cm-content, .cm-line, .xterm, pre *, .code-line, .code-line .line-content, .code-line .line-content *, [data-testid="code-gutter-diff"], [data-markdown-root] :is(code, pre, kbd, samp, .font-mono), [class*="group/file-title"], [class*="group/file-title"] *, [class*="file-title"], [class*="file-path"], [data-path], [data-file-path]) { font-family: ${codeStack} !important; }`
      );
    }
    return blocks.join('\n');
  }

  function agApplyUserFonts(fontsCfg) {
    const css = agBuildUserFontsCss(fontsCfg);
    let fontStyle = document.getElementById('agy-user-fonts');
    if (!css) {
      if (fontStyle) fontStyle.remove();
      return;
    }
    if (!fontStyle) {
      fontStyle = document.createElement('style');
      fontStyle.id = 'agy-user-fonts';
    }
    if (fontStyle.parentNode !== headTarget && headTarget) headTarget.appendChild(fontStyle);
    if (fontStyle.textContent !== css) fontStyle.textContent = css;
  }
  window.__agy_apply_user_fonts = agApplyUserFonts;

  function restoreAllTranslations(root = document.body) {
    if (!root) return;
    try {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const rec = origTextMap.get(node);
        if (rec) {
          if (node.nodeValue === rec.lastVal) node.nodeValue = rec.origRaw;
          origTextMap.delete(node);
        }
      }
      const attrNames = ['title', 'placeholder', 'aria-label'];
      const attrEls = root.querySelectorAll
        ? root.querySelectorAll(
            '[data-ag-orig-title], [data-ag-orig-title-last], [data-ag-orig-placeholder], [data-ag-orig-placeholder-last], [data-ag-orig-aria-label], [data-ag-orig-aria-label-last]'
          )
        : [];
      for (let i = 0; i < attrEls.length; i++) {
        const el = attrEls[i];
        for (let j = 0; j < attrNames.length; j++) {
          const attr = attrNames[j];
          const origAttr = 'data-ag-orig-' + attr;
          const lastAttr = origAttr + '-last';
          if (el.hasAttribute(origAttr) || el.hasAttribute(lastAttr)) {
            const savedOrig = el.getAttribute(origAttr);
            const savedLast = el.getAttribute(lastAttr);
            const cur = el.getAttribute(attr);
            if (savedOrig !== null && (savedLast === null || cur === savedLast)) el.setAttribute(attr, savedOrig);
            el.removeAttribute(origAttr);
            el.removeAttribute(lastAttr);
            delete el['__ag_attr_ver_' + attr];
          }
        }
      }
    } catch (e) {}
  }

  if (!ENABLED) {
    if (window.__ag_i18n_observer) {
      try {
        window.__ag_i18n_observer.disconnect();
      } catch (e) {}
      window.__ag_i18n_observer = null;
    }
    restoreAllTranslations(document.body);
    if (pluginStyle) pluginStyle.remove();
    const fontStyle = document.getElementById('agy-user-fonts');
    if (fontStyle) fontStyle.remove();
    try {
      document.documentElement.removeAttribute('data-ag-os');
    } catch (e) {}
    document
      .querySelectorAll('.ag-context-ring, .agy-speed-badge, #ag-context-ring-tooltip, #agy-speed-tooltip, .agy-turn-nav, #agy-turn-nav-card, .agy-ctxov, .ces-ag-section, .ces-inline, .ces-root, .ces-set, .ces-update-toast, #ag-codex-effort-slider-styles, #agy-pixel-pets, #agy-settings-nav-wrap, #agy-settings-nav-divider, #agy-settings-pane')
      .forEach((el) => el.remove());
    document.querySelectorAll('[data-agy-settings-right-pane]').forEach((el) => el.removeAttribute('data-agy-settings-right-pane'));
    document.querySelectorAll('[data-agy-plugin-settings-open]').forEach((el) => el.removeAttribute('data-agy-plugin-settings-open'));
    window.__ag_body_ready = false;
    window.__agy_plugin_active = false;
    window.__agy_plugin_version = PATCH_VERSION + '-disabled';
    window.__ag_patch_version = window.__agy_plugin_version;
    return;
  }

  agApplyUserFonts(USER_FONTS);
