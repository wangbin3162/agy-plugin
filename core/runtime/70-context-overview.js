/**
 * Part 70: 右侧概览中的上下文窗口明细。
 * 只读取 65-context-ring 已缓存的 payload，不主动读文件，也不展示子智能体列表。
 */
  const AG_CTXOV_ROOT_ID = 'agy-context-overview';
  const AG_CTXOV_CLASS = 'agy-ctxov';
  const AG_CTXOV_STORE_KEY = 'agy-plugin:context-overview-open';
  const AG_CTXOV_CATEGORY_RANK = {
    'chat-messages': 0,
    'system-prompt': 1,
    tools: 2,
    skills: 3,
    subagents: 4,
    plugins: 5,
    other: 6,
    'mcp-tools': 7,
    rules: 8,
    input: 9
  };
  const AG_CTXOV_LABELS = {
    'chat-messages': ['消息', 'Messages'],
    'system-prompt': ['系统提示', 'System prompt'],
    tools: ['系统工具', 'System tools'],
    skills: ['技能', 'Skills'],
    subagents: ['子智能体', 'Subagents'],
    plugins: ['插件', 'Plugins'],
    other: ['其他开销', 'Other'],
    unspecified: ['其他开销', 'Other'],
    'mcp-tools': ['MCP Tools', 'MCP Tools'],
    rules: ['规则', 'Rules'],
    free: ['剩余空间', 'Free space'],
    input: ['输入上下文', 'Input context']
  };

  let agCtxOvTimer = null;
  let agCtxOvObserver = null;
  let agCtxOvScheduleTimer = null;
  let agCtxOvOpen = null;

  function agCtxOvIsZh() {
    return MODULES.i18n !== false;
  }

  function agCtxOvStrings() {
    const zh = agCtxOvIsZh();
    return {
      title: zh ? '上下文窗口' : 'Context window',
      used: zh ? '已使用' : 'Used',
      compacted: (count) => (zh ? `已压缩 ${count} 次` : `Compacted ${count}×`),
      cacheRead: zh ? '缓存复用上下文' : 'Cached context',
      newInput: zh ? '本步新增输入' : 'New input this step',
      estimate: zh ? '分类为本地估算，已归一到已用总量' : 'Categories are local estimates normalized to used tokens'
    };
  }

  function agCtxOvLabel(key, label) {
    const zh = agCtxOvIsZh();
    const normalizedKey = String(key || '').toLowerCase();
    const normalizedLabel = String(label || '').toLowerCase();
    const mapped = AG_CTXOV_LABELS[normalizedKey] || AG_CTXOV_LABELS[normalizedLabel];
    if (mapped) return mapped[zh ? 0 : 1];
    return String(label || '') || (zh ? '其他开销' : 'Other');
  }

  function agCtxOvSafeKey(key) {
    return String(key || 'other')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'other';
  }

  function agCtxOvEscape(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function agCtxOvFormatTokens(raw) {
    const n = Math.max(0, Number(raw) || 0);
    const trim = (text) => text.replace(/\.0$/, '');
    if (n >= 1000000) return `${trim((n / 1000000).toFixed(1))}M`;
    if (n >= 1000) return `${trim((n / 1000).toFixed(1))}k`;
    return String(Math.round(n));
  }

  function agCtxOvFormatPct(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return '—';
    return `${Math.min(100, Math.max(0, n)).toFixed(1)}%`;
  }

  function agCtxOvPct(tokens, limit) {
    const used = Number(tokens);
    const total = Number(limit);
    if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) return null;
    return Number(((Math.max(0, used) / total) * 100).toFixed(1));
  }

  function agCtxOvReadOpen() {
    if (agCtxOvOpen !== null) return agCtxOvOpen;
    try {
      agCtxOvOpen = window.localStorage.getItem(AG_CTXOV_STORE_KEY) !== '0';
    } catch (e) {
      agCtxOvOpen = true;
    }
    return agCtxOvOpen;
  }

  function agCtxOvApplyOpen(root) {
    if (!root) return;
    const open = agCtxOvReadOpen();
    root.setAttribute('data-open', open ? '1' : '0');
    const head = root.querySelector('.agy-ctxov-head');
    if (head) head.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function agCtxOvBind(root) {
    if (!root || root.__agyCtxOvBound) return;
    root.__agyCtxOvBound = true;
    root.addEventListener('click', (event) => {
      const target = event && event.target && event.target.closest ? event.target.closest('.agy-ctxov-head') : null;
      if (!target || !root.contains(target)) return;
      event.preventDefault();
      agCtxOvOpen = !agCtxOvReadOpen();
      try {
        window.localStorage.setItem(AG_CTXOV_STORE_KEY, agCtxOvOpen ? '1' : '0');
      } catch (e) {}
      agCtxOvApplyOpen(root);
    });
  }

  function agCtxOvSortCategories(categories) {
    return categories.slice().sort((a, b) => {
      const rankA = Object.prototype.hasOwnProperty.call(AG_CTXOV_CATEGORY_RANK, a.key)
        ? AG_CTXOV_CATEGORY_RANK[a.key]
        : 50;
      const rankB = Object.prototype.hasOwnProperty.call(AG_CTXOV_CATEGORY_RANK, b.key)
        ? AG_CTXOV_CATEGORY_RANK[b.key]
        : 50;
      return rankA - rankB || b.tokens - a.tokens;
    });
  }

  function agCtxOvNormalizeCategories(payload) {
    const list = Array.isArray(payload.categories) ? payload.categories : [];
    const categories = [];
    for (const raw of list) {
      const tokens = Math.max(0, Math.round(Number(raw && raw.tokens) || 0));
      if (tokens <= 0) continue;
      categories.push({
        key: agCtxOvSafeKey(raw.key || raw.label),
        label: agCtxOvLabel(raw.key, raw.label),
        tokens
      });
    }
    if (categories.length === 0 && Number(payload.ctx) > 0) {
      categories.push({
        key: 'input',
        label: agCtxOvLabel('input', 'Input context'),
        tokens: Math.round(Number(payload.ctx) || 0)
      });
    }
    return agCtxOvSortCategories(categories);
  }

  function agCtxOvRow(key, label, tokens, limit) {
    const pct = agCtxOvPct(tokens, limit);
    return (
      '<div class="agy-ctxov-row" data-key="' +
      agCtxOvSafeKey(key) +
      '">' +
      '<span class="agy-ctxov-dot" aria-hidden="true"></span>' +
      '<span class="agy-ctxov-name" title="' +
      agCtxOvEscape(label) +
      '">' +
      agCtxOvEscape(label) +
      '</span>' +
      '<span class="agy-ctxov-val">' +
      agCtxOvFormatTokens(tokens) +
      '</span>' +
      '<span class="agy-ctxov-pct">' +
      (pct === null ? '—' : agCtxOvFormatPct(pct)) +
      '</span>' +
      '</div>'
    );
  }

  function agCtxOvBuildBar(categories, used, limit) {
    if (!(Number(limit) > 0) || !(Number(used) > 0)) return '';
    const usedPct = Math.min(100, (Number(used) / Number(limit)) * 100);
    const segments = [];
    for (const category of categories) {
      const width = Math.max(0, (category.tokens / Number(used)) * usedPct);
      if (width <= 0) continue;
      segments.push(
        '<span class="agy-ctxov-seg" data-key="' +
          category.key +
          '" style="width:' +
          width.toFixed(2) +
          '%" title="' +
          agCtxOvEscape(category.label + ' · ' + agCtxOvFormatTokens(category.tokens)) +
          '"></span>'
      );
    }
    const freeWidth = Math.max(0, 100 - usedPct);
    if (freeWidth > 0.05) {
      segments.push(
        '<span class="agy-ctxov-seg" data-key="free" style="width:' +
          freeWidth.toFixed(2) +
          '%" title="' +
          agCtxOvEscape(agCtxOvLabel('free', 'Free space')) +
          '"></span>'
      );
    }
    return '<div class="agy-ctxov-bar" role="img" aria-label="' + agCtxOvEscape(agCtxOvStrings().title) + '">' + segments.join('') + '</div>';
  }

  function agCtxOvBuildHtml(payload) {
    if (!payload || !(Number(payload.ctx) > 0)) return '';
    const s = agCtxOvStrings();
    const used = Number(payload.ctx) || 0;
    const limit = Number(payload.limit) || 0;
    const pct = limit > 0 ? agCtxOvPct(used, limit) : null;
    const categories = agCtxOvNormalizeCategories(payload);
    const compactions = Math.max(0, Math.round(Number(payload.compactions) || 0));
    const badge = compactions > 0 ? '<span class="agy-ctxov-badge">' + agCtxOvEscape(s.compacted(compactions)) + '</span>' : '';
    const usageMeta = limit > 0 ? agCtxOvFormatTokens(used) + ' / ' + agCtxOvFormatTokens(limit) : agCtxOvFormatTokens(used);
    const usedLine =
      '<div class="agy-ctxov-usage">' +
      '<span class="agy-ctxov-used">' +
      agCtxOvEscape(s.used) +
      (pct === null ? '' : ' <strong>' + agCtxOvFormatPct(pct) + '</strong>') +
      '</span>' +
      '<span class="agy-ctxov-meta">' +
      agCtxOvEscape(usageMeta) +
      '</span>' +
      '</div>';
    const rows = categories.map((category) => agCtxOvRow(category.key, category.label, category.tokens, limit)).join('');
    const freeTokens = limit > 0 ? Math.max(0, limit - used) : 0;
    const freeRow = limit > 0 ? agCtxOvRow('free', agCtxOvLabel('free', 'Free space'), freeTokens, limit) : '';
    const cacheRead = Math.max(0, Number(payload.cacheReadTokens) || 0);
    const newInput = Math.max(0, Number(payload.inputTokens) || 0);
    const inputDenom = used || cacheRead + newInput;
    const cacheRows =
      inputDenom > 0 && cacheRead + newInput > 0
        ? '<div class="agy-ctxov-sub">' +
          agCtxOvRow('cache-read', s.cacheRead, cacheRead, inputDenom) +
          agCtxOvRow('new-input', s.newInput, newInput, inputDenom) +
          '</div>'
        : '';
    return (
      '<button type="button" class="agy-ctxov-head" aria-expanded="true">' +
      '<span class="agy-ctxov-title">' +
      agCtxOvEscape(s.title) +
      '</span>' +
      badge +
      '<svg class="agy-ctxov-chev" width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>' +
      '</button>' +
      '<div class="agy-ctxov-body">' +
      usedLine +
      agCtxOvBuildBar(categories, used, limit) +
      '<div class="agy-ctxov-list" title="' +
      agCtxOvEscape(s.estimate) +
      '">' +
      rows +
      freeRow +
      '</div>' +
      cacheRows +
      '</div>'
    );
  }

  function agCtxOvRender(root, payload) {
    if (!root || !payload || !(Number(payload.ctx) > 0)) return false;
    const sig = JSON.stringify([
      payload.cid,
      payload.ctx,
      payload.limit,
      payload.pctExact,
      payload.inputTokens,
      payload.cacheReadTokens,
      payload.compactions,
      (payload.categories || []).map((category) => [category.key, category.tokens])
    ]);
    if (root.getAttribute('data-agy-ctxov-rev') !== sig || !root.innerHTML) {
      root.innerHTML = agCtxOvBuildHtml(payload);
      root.setAttribute('data-agy-ctxov-rev', sig);
    }
    root.setAttribute('aria-label', agCtxOvStrings().title);
    agCtxOvApplyOpen(root);
    return true;
  }

  function agCtxOvFindPanel() {
    try {
      return (
        document.querySelector('[data-testid="overview-panel"]') ||
        document.querySelector('[data-testid="overview-panel-sections"]')
      );
    } catch (e) {
      return null;
    }
  }

  function agCtxOvFindContainer(panel) {
    if (!panel || typeof panel.querySelector !== 'function') return panel;
    for (const selector of [
      '[data-testid="overview-panel-content"]',
      '[data-testid="overview-panel-sections"]',
      '[data-testid="overview-panel-body"]'
    ]) {
      try {
        const found = panel.querySelector(selector);
        if (found) return found;
      } catch (e) {}
    }
    return panel;
  }

  function agCtxOvGetActivePayload() {
    try {
      if (SELECTORS.homeGreeting && document.querySelector(SELECTORS.homeGreeting)) return null;
    } catch (e) {}
    let cids = [];
    try {
      cids = typeof agCtxGetCids === 'function' ? agCtxGetCids() : [];
      for (let i = 0; i < cids.length; i++) {
        const payload = ctxByCid[cids[i]];
        if (payload && Number(payload.ctx) > 0) return payload;
      }
    } catch (e) {}
    if (cids.length > 0) return null;
    return ctxLatestPayload || null;
  }

  function agCtxOvRemove() {
    try {
      const roots = document.querySelectorAll(`#${AG_CTXOV_ROOT_ID}`);
      for (let i = 0; i < roots.length; i++) roots[i].remove();
    } catch (e) {}
    try {
      const root = document.getElementById(AG_CTXOV_ROOT_ID);
      if (root) root.remove();
    } catch (e) {}
  }

  function agCtxOvEnsure() {
    if (!MODULES.contextOverview) {
      agCtxOvRemove();
      return false;
    }
    const payload = agCtxOvGetActivePayload();
    const panel = agCtxOvFindPanel();
    if (!panel || !payload || !(Number(payload.ctx) > 0)) {
      agCtxOvRemove();
      return false;
    }
    const container = agCtxOvFindContainer(panel);
    let root = document.getElementById(AG_CTXOV_ROOT_ID);
    if (!root) {
      root = document.createElement('section');
      root.id = AG_CTXOV_ROOT_ID;
      root.className = AG_CTXOV_CLASS;
      root.setAttribute('data-agy-plugin-root', 'context-overview');
      agCtxOvBind(root);
    }
    if (!root.parentElement || root.parentElement !== container) {
      try {
        if (container !== panel && container.firstElementChild) {
          container.insertBefore(root, container.firstElementChild);
        } else {
          container.appendChild(root);
        }
      } catch (e) {
        return false;
      }
    }
    return agCtxOvRender(root, payload);
  }

  function agCtxOvSchedule(delay = 120) {
    if (agCtxOvScheduleTimer) return;
    agCtxOvScheduleTimer = setTimeout(() => {
      agCtxOvScheduleTimer = null;
      try {
        agCtxOvEnsure();
      } catch (e) {}
    }, delay);
  }

  function agCtxOvUpdate() {
    agCtxOvSchedule(60);
  }

  function agCtxOvStart() {
    if (!MODULES.contextOverview) {
      agCtxOvRemove();
      return;
    }
    if (!agCtxOvObserver && typeof MutationObserver === 'function' && document.body) {
      agCtxOvObserver = new MutationObserver(() => agCtxOvSchedule(250));
      try {
        agCtxOvObserver.observe(document.body, { childList: true, subtree: true });
      } catch (e) {}
    }
    agCtxOvEnsure();
    if (!agCtxOvTimer) {
      agCtxOvTimer = setInterval(() => {
        try {
          agCtxOvEnsure();
        } catch (e) {}
      }, 2000);
    }
  }

  function agCtxOvDispose() {
    if (agCtxOvTimer) {
      clearInterval(agCtxOvTimer);
      agCtxOvTimer = null;
    }
    if (agCtxOvScheduleTimer) {
      clearTimeout(agCtxOvScheduleTimer);
      agCtxOvScheduleTimer = null;
    }
    if (agCtxOvObserver) {
      try {
        agCtxOvObserver.disconnect();
      } catch (e) {}
      agCtxOvObserver = null;
    }
    agCtxOvRemove();
    if (window.__agy_context_overview_update === agCtxOvUpdate) {
      try {
        delete window.__agy_context_overview_update;
      } catch (e) {}
    }
  }

  window.__agy_context_overview_update = agCtxOvUpdate;
  window.__agy_context_overview_start = agCtxOvStart;
  window.__agy_context_overview_dispose = agCtxOvDispose;
  window.__agy_context_overview_helpers = {
    formatTokens: agCtxOvFormatTokens,
    formatPct: agCtxOvFormatPct,
    label: agCtxOvLabel,
    sortCategories: agCtxOvSortCategories,
    buildHtml: agCtxOvBuildHtml
  };
