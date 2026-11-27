/**
 * Part 65: 输入框上下文圆环与模型生成速率
 * 纯函数（clampPct / level / formatTokens / buildRingSvg / describe / describeSpeed）无 DOM 依赖，可独立测试。
 */
  const AG_CTX_RING_SELECTOR = '.ag-context-ring';
  const AG_CTX_SPEED_SELECTOR = '.agy-speed-badge';
  const AG_CTX_TOOLTIP_ID = 'ag-context-ring-tooltip';
  const AG_CTX_SPEED_TOOLTIP_ID = 'agy-speed-tooltip';
  const AG_CTX_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const AG_CTX_SIZE = 18;
  const AG_CTX_PX = 16;
  const AG_CTX_RADIUS = 6.5;
  const AG_CTX_CIRCUMFERENCE = 2 * Math.PI * AG_CTX_RADIUS;

  const ctxByCid = (window.__ag_context_by_cid = window.__ag_context_by_cid || Object.create(null));
  let ctxLatestPayload = null;
  let ctxMountTimer = null;
  let ctxTooltipEl = null;
  let ctxTooltipShowTimer = null;
  let ctxTooltipHideTimer = null;
  let speedTooltipEl = null;
  let speedTooltipShowTimer = null;
  let speedTooltipHideTimer = null;
  let ctxGlobalListenersBound = false;

  function agCtxClampPct(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function agCtxLevel(pct) {
    const p = Number(pct);
    if (!Number.isFinite(p)) return 'unknown';
    if (p >= 95) return 'crit';
    if (p >= 80) return 'warn';
    return 'ok';
  }

  function agCtxFormatTokens(raw) {
    const n = Math.max(0, Number(raw) || 0);
    const trim = (text) => text.replace(/\.0$/, '');
    if (n >= 1000000) return `${trim((n / 1000000).toFixed(1))}M`;
    if (n >= 1000) return `${trim((n / 1000).toFixed(1))}k`;
    return String(Math.round(n));
  }

  function agCtxBuildRingSvg(pct, level) {
    const p = agCtxClampPct(pct);
    const lv = level || agCtxLevel(p);
    const offset = AG_CTX_CIRCUMFERENCE * (1 - p / 100);
    return (
      `<svg class="ag-ctx-ring-svg" width="${AG_CTX_PX}" height="${AG_CTX_PX}" viewBox="0 0 ${AG_CTX_SIZE} ${AG_CTX_SIZE}" aria-hidden="true" focusable="false">` +
      `<circle class="ag-ctx-ring-track" cx="${AG_CTX_SIZE / 2}" cy="${AG_CTX_SIZE / 2}" r="${AG_CTX_RADIUS}"></circle>` +
      `<circle class="ag-ctx-ring-arc ag-ctx-level-${lv}" cx="${AG_CTX_SIZE / 2}" cy="${AG_CTX_SIZE / 2}" r="${AG_CTX_RADIUS}" ` +
      `stroke-dasharray="${AG_CTX_CIRCUMFERENCE.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"></circle>` +
      '</svg>'
    );
  }

  function agCtxDescribe(payload) {
    if (!payload || payload.hasData !== true) return null;
    const limit = Number(payload.limit) || 0;
    const ctx = Number(payload.ctx) || 0;
    if (limit <= 0 || ctx <= 0) return null;
    const pct = agCtxClampPct(payload.pct);
    const level = agCtxLevel(pct);
    return {
      pct,
      level,
      used: agCtxFormatTokens(ctx),
      limit: agCtxFormatTokens(limit),
      model: String(payload.model || '').replace(/\s*\([^)]*\)\s*$/, '').trim(),
      aria: `上下文用量 ${pct}%，已用 ${agCtxFormatTokens(ctx)} / 上限 ${agCtxFormatTokens(limit)}`,
      pctText: `上下文用量 ${pct}%`,
      detailText: `已用 ${agCtxFormatTokens(ctx)} / 上限 ${agCtxFormatTokens(limit)}`,
      ringLabel: `${pct}%`
    };
  }

  function agCtxDescribeSpeed(payload) {
    if (!payload) return null;
    const tps = Number(payload.tps) || 0;
    const outTok = Number(payload.outTok) || 0;
    if (tps <= 0 || outTok <= 0) return null;
    const label = `${tps >= 10 ? Math.round(tps) : tps.toFixed(1)} tok/s`;
    const level = tps >= 60 ? 'fast' : tps < 25 ? 'slow' : 'normal';
    const e2e = Number(payload.e2eTps) || 0;
    const ttft = Number(payload.ttft) || 0;
    const parts = [];
    if (e2e > 0 && Math.abs(e2e - tps) >= 0.5) parts.push(`端到端 ${e2e >= 10 ? Math.round(e2e) : e2e.toFixed(1)} tok/s`);
    if (ttft > 0) parts.push(`首字 ${ttft < 10 ? ttft.toFixed(1) : Math.round(ttft)}s`);
    parts.push(`输出 ${agCtxFormatTokens(outTok)} tok`);
    return {
      label,
      aria: `生成速率 ${label}`,
      detailText: parts.join(' · '),
      model: String(payload.model || '').replace(/\s*\([^)]*\)\s*$/, '').trim(),
      level
    };
  }

  function agCtxGetPayloadForBox(box) {
    let cid = '';
    try {
      cid = agCtxExtractCid(box);
    } catch (e) {}
    if (cid) return ctxByCid[cid] || null;
    try {
      if (document.querySelector(SELECTORS.homeGreeting)) return null;
    } catch (e) {}
    return ctxLatestPayload;
  }

  function agCtxExtractCid(box) {
    if (!box) return '';
    const valid = (raw) => {
      const s = String(raw || '').trim();
      return AG_CTX_UUID_RE.test(s) ? s : '';
    };
    try {
      const holder = box.closest ? box.closest('[data-cascade-id]') : null;
      const holderCid = holder ? valid(holder.getAttribute('data-cascade-id')) : '';
      if (holderCid) return holderCid;

      const view = box.closest ? box.closest('[data-testid="conversation-view"]') : null;
      const viewCid = view ? valid(view.getAttribute('data-cascade-id')) : '';
      if (viewCid) return viewCid;

      const fk = Object.keys(box).find(
        (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
      );
      let cur = fk ? box[fk] : null;
      for (let i = 0; i < 40 && cur; i++, cur = cur.return) {
        const props = cur.memoizedProps || {};
        const direct = valid(props.cascadeId);
        if (direct) return direct;
        const val = props.value;
        const asp =
          val &&
          ((val.cascadeContext && val.cascadeContext.state && val.cascadeContext.state.agentStateProvider) ||
            val.agentStateProvider);
        if (asp && typeof asp.getState === 'function') {
          const state = asp.getState();
          const cid = valid(state && state.conversationId);
          if (cid) return cid;
        }
      }

      const pathStr = String(window.location && window.location.pathname ? window.location.pathname : '');
      const m = pathStr.match(/\/c\/([0-9a-f-]{36})/i);
      if (m) return valid(m[1]);
    } catch (e) {}
    return '';
  }

  function agCtxIsHorizontalRow(el) {
    if (!el || typeof window.getComputedStyle !== 'function') return true;
    try {
      const cs = window.getComputedStyle(el);
      const display = cs && cs.display ? String(cs.display) : '';
      const dir = cs && cs.flexDirection ? String(cs.flexDirection) : '';
      return display.includes('flex') && dir.startsWith('row');
    } catch (e) {
      return true;
    }
  }

  function agCtxIsHidden(el) {
    if (!el) return true;
    try {
      if (el.hidden || (el.closest && el.closest('[hidden]'))) return true;
      if (typeof window.getComputedStyle === 'function') {
        const cs = window.getComputedStyle(el);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return true;
      }
    } catch (e) {}
    return false;
  }

  function agCtxFindAnchor(box) {
    if (!box) return null;
    const trigger = box.querySelector('[data-testid="model-selector-trigger"]');
    if (!trigger) return null;

    const extractPair = (row) => {
      if (!row || row === box || !box.contains(row)) return null;
      const kids = Array.from(row.children).filter((el) => !el.classList || !el.classList.contains('ag-context-ring'));
      if (kids.length < 2) return null;
      const left = kids[0];
      const right = kids[kids.length - 1];
      if (!left || !right || left === right || !left.contains(trigger)) return null;
      return { row, right };
    };

    if (trigger.closest) {
      const explicit = trigger.closest('.agy-composer-footer, [data-agent-composer-root]');
      const explicitPair = extractPair(explicit);
      if (explicitPair) return explicitPair;
    }

    let row = trigger.parentElement;
    let best = null;
    for (let i = 0; i < 12 && row && row !== box; i++, row = row.parentElement) {
      const pair = extractPair(row);
      if (!pair || !agCtxIsHorizontalRow(row)) continue;
      best = pair;
    }
    return best;
  }

  function agCtxEnsureTooltip() {
    if (ctxTooltipEl && ctxTooltipEl.isConnected) return ctxTooltipEl;
    let el = document.getElementById(AG_CTX_TOOLTIP_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = AG_CTX_TOOLTIP_ID;
      el.className = 'ag-context-ring-tooltip';
      el.setAttribute('role', 'tooltip');
      document.body.appendChild(el);
    }
    ctxTooltipEl = el;
    return el;
  }

  function agCtxPositionTooltip(ring) {
    const tt = agCtxEnsureTooltip();
    const rect = ring.getBoundingClientRect();
    const center = rect.left + rect.width / 2;
    tt.setAttribute('data-placement', 'top');
    tt.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
    tt.style.top = `${Math.round(rect.top - 8)}px`;
    tt.setAttribute('data-visible', '1');

    let box = null;
    try {
      box = tt.getBoundingClientRect();
    } catch (e) {}
    const width = box ? Number(box.width) || 0 : 0;
    const height = box ? Number(box.height) || 0 : 0;
    const viewportWidth = Number(window.innerWidth) || 0;
    const margin = 8;
    if (width > 0 && viewportWidth > 0) {
      const minCenter = margin + width / 2;
      const maxCenter = viewportWidth - margin - width / 2;
      const clamped = Math.min(Math.max(center, minCenter), maxCenter);
      tt.style.left = `${Math.round(clamped)}px`;
    }
    if (height > 0 && rect.top - margin - height < margin) {
      tt.setAttribute('data-placement', 'bottom');
      tt.style.top = `${Math.round(rect.bottom + margin)}px`;
    }
  }

  function agCtxShowTooltip(ring) {
    const payload = ring.__agCtxPayload;
    const desc = agCtxDescribe(payload);
    if (!desc) return;
    const tt = agCtxEnsureTooltip();
    tt.textContent = '';
    const richHtml = typeof agCtxOvBuildHtml === 'function' ? agCtxOvBuildHtml(payload) : '';
    if (richHtml) {
      tt.className = 'ag-context-ring-tooltip ag-ctx-detail-card';
      tt.innerHTML = richHtml;
      agCtxPositionTooltip(ring);
      return;
    }
    tt.className = 'ag-context-ring-tooltip';
    const pctEl = document.createElement('div');
    pctEl.className = 'ag-ctx-tt-pct';
    pctEl.textContent = desc.pctText;
    const detailEl = document.createElement('div');
    detailEl.className = 'ag-ctx-tt-detail';
    detailEl.textContent = desc.detailText;
    tt.appendChild(pctEl);
    tt.appendChild(detailEl);
    if (desc.model) {
      const modelEl = document.createElement('div');
      modelEl.className = 'ag-ctx-tt-model';
      modelEl.textContent = desc.model;
      tt.appendChild(modelEl);
    }
    agCtxPositionTooltip(ring);
  }

  function agCtxHideTooltip() {
    if (ctxTooltipShowTimer) {
      clearTimeout(ctxTooltipShowTimer);
      ctxTooltipShowTimer = null;
    }
    if (ctxTooltipEl) ctxTooltipEl.removeAttribute('data-visible');
  }

  function agCtxEnsureSpeedTooltip() {
    if (speedTooltipEl && speedTooltipEl.isConnected) return speedTooltipEl;
    let el = document.getElementById(AG_CTX_SPEED_TOOLTIP_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = AG_CTX_SPEED_TOOLTIP_ID;
      el.className = 'agy-speed-tooltip';
      el.setAttribute('role', 'tooltip');
      document.body.appendChild(el);
    }
    speedTooltipEl = el;
    return el;
  }

  function agCtxShowSpeedTooltip(badge) {
    const desc = agCtxDescribeSpeed(badge.__agySpeedPayload);
    if (!desc) return;
    const tt = agCtxEnsureSpeedTooltip();
    tt.textContent = '';
    const main = document.createElement('div');
    main.className = 'agy-speed-tt-main';
    main.textContent = desc.label;
    const detail = document.createElement('div');
    detail.className = 'ag-ctx-tt-detail';
    detail.textContent = desc.detailText;
    tt.appendChild(main);
    tt.appendChild(detail);
    if (desc.model) {
      const model = document.createElement('div');
      model.className = 'ag-ctx-tt-model';
      model.textContent = desc.model;
      tt.appendChild(model);
    }
    const rect = badge.getBoundingClientRect();
    tt.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
    tt.style.top = `${Math.round(rect.top - 8)}px`;
    tt.setAttribute('data-visible', '1');
  }

  function agCtxHideSpeedTooltip() {
    if (speedTooltipShowTimer) {
      clearTimeout(speedTooltipShowTimer);
      speedTooltipShowTimer = null;
    }
    if (speedTooltipEl) speedTooltipEl.removeAttribute('data-visible');
  }

  function agCtxBindSpeedBadge(badge) {
    if (badge.__agySpeedBound) return;
    badge.__agySpeedBound = true;
    const show = () => {
      if (speedTooltipHideTimer) {
        clearTimeout(speedTooltipHideTimer);
        speedTooltipHideTimer = null;
      }
      if (speedTooltipShowTimer) clearTimeout(speedTooltipShowTimer);
      speedTooltipShowTimer = setTimeout(() => {
        speedTooltipShowTimer = null;
        agCtxShowSpeedTooltip(badge);
      }, 60);
    };
    const hide = () => {
      if (speedTooltipShowTimer) {
        clearTimeout(speedTooltipShowTimer);
        speedTooltipShowTimer = null;
      }
      if (speedTooltipHideTimer) clearTimeout(speedTooltipHideTimer);
      speedTooltipHideTimer = setTimeout(() => {
        speedTooltipHideTimer = null;
        agCtxHideSpeedTooltip();
      }, 120);
    };
    badge.addEventListener('mouseenter', show);
    badge.addEventListener('mouseleave', hide);
    badge.addEventListener('focus', show);
    badge.addEventListener('blur', hide);
  }

  function agCtxBindRing(ring) {
    if (ring.__agCtxBound) return;
    ring.__agCtxBound = true;
    const scheduleShow = () => {
      if (ctxTooltipHideTimer) {
        clearTimeout(ctxTooltipHideTimer);
        ctxTooltipHideTimer = null;
      }
      if (ctxTooltipShowTimer) clearTimeout(ctxTooltipShowTimer);
      ctxTooltipShowTimer = setTimeout(() => {
        ctxTooltipShowTimer = null;
        agCtxShowTooltip(ring);
      }, 60);
    };
    const scheduleHide = () => {
      if (ctxTooltipShowTimer) {
        clearTimeout(ctxTooltipShowTimer);
        ctxTooltipShowTimer = null;
      }
      if (ctxTooltipHideTimer) clearTimeout(ctxTooltipHideTimer);
      ctxTooltipHideTimer = setTimeout(() => {
        ctxTooltipHideTimer = null;
        agCtxHideTooltip();
      }, 120);
    };
    ring.addEventListener('mouseenter', scheduleShow);
    ring.addEventListener('mouseleave', scheduleHide);
    ring.addEventListener('focus', scheduleShow);
    ring.addEventListener('blur', scheduleHide);
  }

  function agCtxRenderRing(ring, payload) {
    const desc = agCtxDescribe(payload);
    if (!desc) {
      agCtxHideTooltip();
      ring.remove();
      return false;
    }
    ring.__agCtxPayload = payload;
    ring.setAttribute('data-level', desc.level);
    ring.setAttribute('aria-label', desc.aria);
    ring.setAttribute('aria-describedby', AG_CTX_TOOLTIP_ID);
    const svg = agCtxBuildRingSvg(desc.pct, desc.level);
    const label = `<span class="ag-context-pct">${desc.ringLabel}</span>`;
    const ringSig = `${desc.pct}:${desc.level}:${desc.ringLabel}`;
    if (ring.getAttribute('data-ag-svg-pct') !== ringSig) {
      ring.innerHTML = svg + label;
      ring.setAttribute('data-ag-svg-pct', ringSig);
    }
    const tt = ctxTooltipEl;
    if (tt && tt.getAttribute('data-visible') === '1' && ring.matches(':hover')) agCtxShowTooltip(ring);
    return true;
  }

  function agCtxMountForBox(box, payload) {
    const anchor = agCtxFindAnchor(box);
    const ringDesc = agCtxDescribe(payload);
    const speedDesc = agCtxDescribeSpeed(payload);
    if (!anchor) {
      const staleRing = box.querySelector(AG_CTX_RING_SELECTOR);
      const staleSpeed = box.querySelector(AG_CTX_SPEED_SELECTOR);
      if (staleRing) staleRing.remove();
      if (staleSpeed) staleSpeed.remove();
      return false;
    }
    let ring = box.querySelector(AG_CTX_RING_SELECTOR);
    let speed = box.querySelector(AG_CTX_SPEED_SELECTOR);

    if (ringDesc) {
      if (!ring) {
        ring = document.createElement('div');
        ring.className = 'ag-context-ring';
        ring.setAttribute('role', 'img');
        ring.setAttribute('tabindex', '0');
        agCtxBindRing(ring);
      }
      if (ring.parentElement !== anchor.row) anchor.row.insertBefore(ring, anchor.right);
      agCtxRenderRing(ring, payload);
    } else if (ring) {
      agCtxHideTooltip();
      ring.remove();
      ring = null;
    }

    if (speedDesc) {
      if (!speed) {
        speed = document.createElement('div');
        speed.className = 'agy-speed-badge';
        speed.setAttribute('role', 'note');
        speed.setAttribute('tabindex', '0');
        agCtxBindSpeedBadge(speed);
      }
      speed.__agySpeedPayload = payload;
      speed.setAttribute('aria-label', speedDesc.aria);
      speed.setAttribute('data-level', speedDesc.level);
      if (speed.textContent !== speedDesc.label) speed.textContent = speedDesc.label;
      if (speed.parentElement !== anchor.row || speed.nextElementSibling !== anchor.right) {
        anchor.row.insertBefore(speed, anchor.right);
      }
      const tt = speedTooltipEl;
      if (tt && tt.getAttribute('data-visible') === '1' && speed.matches(':hover')) {
        agCtxShowSpeedTooltip(speed);
      }
    } else if (speed) {
      agCtxHideSpeedTooltip();
      speed.remove();
    }

    return Boolean(ringDesc || speedDesc);
  }

  function agCtxRemoveBoxMetrics(box) {
    const ring = box && box.querySelector ? box.querySelector(AG_CTX_RING_SELECTOR) : null;
    const speed = box && box.querySelector ? box.querySelector(AG_CTX_SPEED_SELECTOR) : null;
    if (ring || speed) {
      agCtxHideTooltip();
      agCtxHideSpeedTooltip();
    }
    if (ring) {
      ring.remove();
    }
    if (speed) speed.remove();
  }

  function agCtxEnsureAll() {
    if (!document.body) return 0;
    const boxes = document.querySelectorAll(`[id="${SELECTORS.inputBoxId}"]`);
    const activeBoxes = new Set();
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (!box || agCtxIsHidden(box)) continue;
      activeBoxes.add(box);
      const payload = agCtxGetPayloadForBox(box);
      if (!payload || (!agCtxDescribe(payload) && !agCtxDescribeSpeed(payload))) {
        agCtxRemoveBoxMetrics(box);
        continue;
      }
      agCtxMountForBox(box, payload);
    }
    document.querySelectorAll(`${AG_CTX_RING_SELECTOR}, ${AG_CTX_SPEED_SELECTOR}`).forEach((el) => {
      const owner = el.closest ? el.closest(`[id="${SELECTORS.inputBoxId}"]`) : null;
      if (!owner || !activeBoxes.has(owner)) el.remove();
    });
    window.__ag_context_ring_count = document.querySelectorAll(AG_CTX_RING_SELECTOR).length;
    window.__ag_context_speed_count = document.querySelectorAll(AG_CTX_SPEED_SELECTOR).length;
    return window.__ag_context_ring_count;
  }

  function agCtxRememberPayload(payload) {
    if (!payload || typeof payload !== 'object') return;
    const cid = String(payload.cid || '').trim();
    if (AG_CTX_UUID_RE.test(cid)) {
      ctxByCid[cid] = payload;
      const keys = Object.keys(ctxByCid);
      if (keys.length > 12) delete ctxByCid[keys[0]];
    }
    if (!ctxLatestPayload || Number(payload.updatedAt || 0) >= Number(ctxLatestPayload.updatedAt || 0)) {
      ctxLatestPayload = payload;
    }
  }

  function agCtxApply(payloads) {
    const list = Array.isArray(payloads)
      ? payloads
      : payloads && Array.isArray(payloads.payloads)
        ? payloads.payloads
        : payloads && typeof payloads === 'object'
          ? [payloads]
          : [];
    for (let i = 0; i < list.length; i++) agCtxRememberPayload(list[i]);
    return MODULES.contextUsage ? agCtxEnsureAll() : 0;
  }

  function agCtxGetCids() {
    const out = [];
    try {
      const boxes = document.querySelectorAll(`[id="${SELECTORS.inputBoxId}"]`);
      for (let i = 0; i < boxes.length; i++) {
        const cid = agCtxExtractCid(boxes[i]);
        if (cid && !out.includes(cid)) out.push(cid);
      }
    } catch (e) {}
    return out.slice(0, 6);
  }

  function agCtxBindGlobalHooks() {
    if (ctxGlobalListenersBound) return;
    ctxGlobalListenersBound = true;
    const prev = window.__ag_ctx_global_handlers;
    if (prev) {
      try {
        window.removeEventListener('resize', prev.resize);
        window.removeEventListener('scroll', prev.scroll, true);
      } catch (e) {}
    }
    const hideAll = () => {
      agCtxHideTooltip();
      agCtxHideSpeedTooltip();
    };
    const handlers = { resize: hideAll, scroll: hideAll };
    window.__ag_ctx_global_handlers = handlers;
    window.addEventListener('resize', handlers.resize, { passive: true });
    window.addEventListener('scroll', handlers.scroll, { passive: true, capture: true });
  }

  function agCtxStart() {
    agCtxBindGlobalHooks();
    document
      .querySelectorAll(
        `${AG_CTX_RING_SELECTOR}, ${AG_CTX_SPEED_SELECTOR}, #${AG_CTX_TOOLTIP_ID}, #${AG_CTX_SPEED_TOOLTIP_ID}`
      )
      .forEach((el) => el.remove());
    ctxTooltipEl = null;
    speedTooltipEl = null;
    agCtxEnsureAll();
    if (!ctxMountTimer) {
      ctxMountTimer = setInterval(() => {
        try {
          agCtxEnsureAll();
        } catch (e) {}
      }, 2000);
    }
  }

  function agCtxDispose() {
    if (ctxMountTimer) {
      clearInterval(ctxMountTimer);
      ctxMountTimer = null;
    }
    if (ctxTooltipShowTimer) {
      clearTimeout(ctxTooltipShowTimer);
      ctxTooltipShowTimer = null;
    }
    if (ctxTooltipHideTimer) {
      clearTimeout(ctxTooltipHideTimer);
      ctxTooltipHideTimer = null;
    }
    if (speedTooltipShowTimer) {
      clearTimeout(speedTooltipShowTimer);
      speedTooltipShowTimer = null;
    }
    if (speedTooltipHideTimer) {
      clearTimeout(speedTooltipHideTimer);
      speedTooltipHideTimer = null;
    }
    const handlers = window.__ag_ctx_global_handlers;
    if (handlers) {
      try {
        window.removeEventListener('resize', handlers.resize);
        window.removeEventListener('scroll', handlers.scroll, true);
      } catch (e) {}
      window.__ag_ctx_global_handlers = null;
    }
    ctxGlobalListenersBound = false;
    document
      .querySelectorAll(
        `${AG_CTX_RING_SELECTOR}, ${AG_CTX_SPEED_SELECTOR}, #${AG_CTX_TOOLTIP_ID}, #${AG_CTX_SPEED_TOOLTIP_ID}`
      )
      .forEach((el) => el.remove());
    ctxTooltipEl = null;
    speedTooltipEl = null;
    window.__ag_context_ring_count = 0;
    window.__ag_context_speed_count = 0;
  }

  window.__ag_context_apply = agCtxApply;
  window.__ag_context_get_cids = agCtxGetCids;
  window.__ag_context_dispose = agCtxDispose;
  window.__ag_context_ring_helpers = {
    clampPct: agCtxClampPct,
    level: agCtxLevel,
    formatTokens: agCtxFormatTokens,
    buildRingSvg: agCtxBuildRingSvg,
    describe: agCtxDescribe,
    describeSpeed: agCtxDescribeSpeed
  };
