/**
 * Part 70: 上下文窗口悬停明细。
 * 只负责把 65-context-ring 已缓存的 payload 拼成卡片 HTML，不挂载侧栏，也不展示子智能体列表。
 */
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
    return (
      String(key || 'other')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'other'
    );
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
    return (
      '<div class="agy-ctxov-bar" role="img" aria-label="' +
      agCtxOvEscape(agCtxOvStrings().title) +
      '">' +
      segments.join('') +
      '</div>'
    );
  }

  function agCtxOvBuildHtml(payload) {
    if (!payload || !(Number(payload.ctx) > 0)) return '';
    const s = agCtxOvStrings();
    const used = Number(payload.ctx) || 0;
    const limit = Number(payload.limit) || 0;
    const pct = limit > 0 ? agCtxOvPct(used, limit) : null;
    const categories = agCtxOvNormalizeCategories(payload);
    const compactions = Math.max(0, Math.round(Number(payload.compactions) || 0));
    const badge =
      compactions > 0
        ? '<span class="agy-ctxov-badge">' + agCtxOvEscape(s.compacted(compactions)) + '</span>'
        : '';
    const usageMeta =
      limit > 0 ? agCtxOvFormatTokens(used) + ' / ' + agCtxOvFormatTokens(limit) : agCtxOvFormatTokens(used);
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
    const rows = categories
      .map((category) => agCtxOvRow(category.key, category.label, category.tokens, limit))
      .join('');
    const freeTokens = limit > 0 ? Math.max(0, limit - used) : 0;
    const freeRow =
      limit > 0 ? agCtxOvRow('free', agCtxOvLabel('free', 'Free space'), freeTokens, limit) : '';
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
    const model = String(payload.model || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    const modelRow = model ? '<div class="agy-ctxov-foot">' + agCtxOvEscape(model) + '</div>' : '';
    return (
      '<div class="agy-ctxov">' +
      '<div class="agy-ctxov-head">' +
      '<span class="agy-ctxov-title">' +
      agCtxOvEscape(s.title) +
      '</span>' +
      badge +
      '</div>' +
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
      modelRow +
      '</div>' +
      '</div>'
    );
  }

  window.__agy_context_details_helpers = {
    formatTokens: agCtxOvFormatTokens,
    formatPct: agCtxOvFormatPct,
    label: agCtxOvLabel,
    sortCategories: agCtxOvSortCategories,
    buildHtml: agCtxOvBuildHtml
  };
