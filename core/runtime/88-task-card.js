/**
 * Part 88: 任务进度卡。
 * 读当前对话里最新一条助手消息的清单和可见步骤，显示进度、阶段和耗时。可拖拽、可收起。
 */
  const AGY_TASK_POS_KEY = 'agy-task-card-pos';
  const AGY_TASK_FOLD_KEY = 'agy-task-card-folded';
  let agyTaskEl = null;
  let agyTaskTimer = 0;
  let agyTaskObserver = null;
  let agyTaskStartedAt = 0;
  let agyTaskClock = 0;
  let agyTaskDrag = null;

  function agyTaskEsc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function agyTaskLatestAssistant() {
    const view = document.querySelector('[data-testid="conversation-view"]') || document.body;
    if (!view) return null;
    const nodes = view.querySelectorAll(
      '[data-testid="assistant-message-content"], [data-markdown-root], [data-testid="agent-response"]'
    );
    return nodes.length ? nodes[nodes.length - 1] : null;
  }

  function agyTaskReadChecklist(root) {
    if (!root) return [];
    const boxes = root.querySelectorAll('input[type="checkbox"], [role="checkbox"]');
    if (boxes.length) {
      const items = [];
      for (let i = 0; i < boxes.length && items.length < 12; i++) {
        const box = boxes[i];
        const row = box.closest ? box.closest('li, label, [role="listitem"]') : null;
        const title = String(box.getAttribute('aria-label') || (row && row.textContent) || '')
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 80);
        if (!title) continue;
        const checked = box.checked === true || box.getAttribute('aria-checked') === 'true';
        items.push({ title, status: checked ? 'done' : 'pending' });
      }
      const firstOpen = items.findIndex((item) => item.status !== 'done');
      if (firstOpen >= 0) items[firstOpen].status = 'active';
      return items;
    }
    return __agyLib.parseChecklist(root.innerText || root.textContent || '').slice(0, 12);
  }

  function agyTaskReadTools(root) {
    if (!root || !root.querySelectorAll) return [];
    const nodes = root.querySelectorAll('[data-testid*="tool"], [data-testid*="step"], [class*="tool-call"]');
    const out = [];
    for (let i = 0; i < nodes.length && out.length < 6; i++) {
      const text = String(nodes[i].innerText || nodes[i].textContent || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 72);
      if (text && out.indexOf(text) === -1) out.push(text);
    }
    return out;
  }

  function agyTaskRunning(root) {
    const view = document.querySelector('[data-testid="conversation-view"]');
    const scope = view || document.body;
    if (!scope) return false;
    if (scope.querySelector('[data-testid="status-loading-spinner"], [aria-busy="true"]')) return true;
    return Boolean(root && root.querySelector && root.querySelector('[data-testid="status-loading-spinner"], [aria-busy="true"]'));
  }

  function agyTaskSnapshot() {
    const root = agyTaskLatestAssistant();
    const checklist = agyTaskReadChecklist(root);
    const tools = agyTaskReadTools(root);
    const running = agyTaskRunning(root);
    const retry = __agyLib.classifyRetry(root && (root.innerText || root.textContent));
    const done = checklist.filter((item) => item.status === 'done').length;
    let phase = '';
    if (retry && running) phase = '重试';
    else if (running && tools.length) phase = '执行工具';
    else if (running) phase = '思考中';
    else if (checklist.length && done < checklist.length) phase = '进行中';
    else if (checklist.length) phase = '已完成';
    const visible = Boolean(phase && (running || checklist.length || tools.length));
    return { checklist, tools, running, retry, done, phase, visible };
  }

  function agyTaskRing(done, total, running) {
    const pct = total > 0 ? Math.max(0, Math.min(1, done / total)) : running ? 0.18 : 0;
    const c = 2 * Math.PI * 15;
    const dash = (pct * c).toFixed(2);
    return (
      '<svg class="agy-task-ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15"></circle><circle cx="18" cy="18" r="15" stroke-dasharray="' +
      dash +
      ' ' +
      c.toFixed(2) +
      '"></circle></svg>'
    );
  }

  function agyTaskClockText() {
    if (!agyTaskStartedAt) return '';
    const sec = Math.max(0, Math.floor((Date.now() - agyTaskStartedAt) / 1000));
    if (sec < 60) return sec + 's';
    const min = Math.floor(sec / 60);
    return min + 'm ' + (sec % 60) + 's';
  }

  function agyTaskReadPos() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(AGY_TASK_POS_KEY) || 'null');
      if (raw && Number.isFinite(raw.x) && Number.isFinite(raw.y)) return raw;
    } catch (e) {}
    return null;
  }

  function agyTaskApplyPos() {
    if (!agyTaskEl) return;
    const pos = agyTaskReadPos();
    if (!pos) {
      agyTaskEl.style.right = '16px';
      agyTaskEl.style.bottom = '92px';
      agyTaskEl.style.left = 'auto';
      agyTaskEl.style.top = 'auto';
      return;
    }
    agyTaskEl.style.left = Math.max(8, pos.x) + 'px';
    agyTaskEl.style.top = Math.max(8, pos.y) + 'px';
    agyTaskEl.style.right = 'auto';
    agyTaskEl.style.bottom = 'auto';
  }

  function agyTaskEnsure() {
    if (agyTaskEl) return agyTaskEl;
    const el = document.createElement('section');
    el.id = 'agy-task-card';
    el.setAttribute('data-agy-no-i18n', '');
    el.addEventListener('pointerdown', (ev) => {
      const handle = ev.target && ev.target.closest ? ev.target.closest('[data-agy-task-drag]') : null;
      if (!handle || ev.button !== 0) return;
      const rect = el.getBoundingClientRect();
      agyTaskDrag = { dx: ev.clientX - rect.left, dy: ev.clientY - rect.top, pointerId: ev.pointerId };
      handle.setPointerCapture && handle.setPointerCapture(ev.pointerId);
    });
    el.addEventListener('pointermove', (ev) => {
      if (!agyTaskDrag || agyTaskDrag.pointerId !== ev.pointerId) return;
      const x = Math.max(8, Math.min(window.innerWidth - 80, ev.clientX - agyTaskDrag.dx));
      const y = Math.max(8, Math.min(window.innerHeight - 48, ev.clientY - agyTaskDrag.dy));
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    });
    el.addEventListener('pointerup', (ev) => {
      if (!agyTaskDrag || agyTaskDrag.pointerId !== ev.pointerId) return;
      const rect = el.getBoundingClientRect();
      try {
        sessionStorage.setItem(AGY_TASK_POS_KEY, JSON.stringify({ x: rect.left, y: rect.top }));
      } catch (e) {}
      agyTaskDrag = null;
    });
    el.addEventListener('click', (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('[data-agy-task-fold]') : null;
      if (!btn) return;
      const next = el.getAttribute('data-folded') === '1' ? '0' : '1';
      el.setAttribute('data-folded', next);
      try {
        sessionStorage.setItem(AGY_TASK_FOLD_KEY, next);
      } catch (e) {}
    });
    document.body.appendChild(el);
    agyTaskEl = el;
    agyTaskApplyPos();
    try {
      el.setAttribute('data-folded', sessionStorage.getItem(AGY_TASK_FOLD_KEY) === '1' ? '1' : '0');
    } catch (e) {
      el.setAttribute('data-folded', '0');
    }
    return el;
  }

  function agyTaskRender(snapshot) {
    const el = agyTaskEnsure();
    const folded = el.getAttribute('data-folded') === '1';
    const total = snapshot.checklist.length;
    const current = snapshot.checklist.find((item) => item.status === 'active');
    const tool = snapshot.tools.length ? snapshot.tools[snapshot.tools.length - 1] : '';
    const detail = snapshot.retry || (current && current.title) || tool || snapshot.phase;
    const rows = snapshot.checklist
      .slice(0, 8)
      .map((item) => '<li data-status="' + item.status + '">' + agyTaskEsc(item.title) + '</li>')
      .join('');
    el.setAttribute('data-phase', snapshot.phase);
    el.innerHTML =
      '<header data-agy-task-drag="1"><span class="agy-task-phase">' +
      agyTaskEsc(snapshot.phase) +
      '</span><span class="agy-task-count">' +
      (total ? snapshot.done + '/' + total : agyTaskEsc(agyTaskClockText())) +
      '</span><button type="button" data-agy-task-fold="1" aria-label="' +
      (folded ? '展开任务卡' : '收起任务卡') +
      '">' +
      (folded ? '▸' : '▾') +
      '</button></header>' +
      (folded
        ? ''
        : '<div class="agy-task-body">' +
          agyTaskRing(snapshot.done, total, snapshot.running) +
          '<div class="agy-task-copy"><div class="agy-task-detail">' +
          agyTaskEsc(detail) +
          '</div><div class="agy-task-time">' +
          agyTaskEsc(agyTaskClockText() || (snapshot.running ? '刚刚开始' : '')) +
          '</div></div></div>' +
          (rows ? '<ol class="agy-task-list">' + rows + '</ol>' : ''));
  }

  function agyTaskTick() {
    if (agyTaskDrag) return;
    const snapshot = agyTaskSnapshot();
    if (!snapshot.visible) {
      agyTaskStartedAt = 0;
      if (agyTaskEl) {
        agyTaskEl.remove();
        agyTaskEl = null;
      }
      return;
    }
    if (!agyTaskStartedAt) agyTaskStartedAt = Date.now();
    agyTaskRender(snapshot);
  }

  function agyTaskCardStart() {
    agyTaskTick();
    agyTaskClock = window.setInterval(agyTaskTick, 1000);
    agyTaskObserver = new MutationObserver(() => {
      if (agyTaskTimer) return;
      agyTaskTimer = window.setTimeout(() => {
        agyTaskTimer = 0;
        agyTaskTick();
      }, 180);
    });
    const root = document.querySelector('[data-testid="conversation-view"]') || document.body;
    if (root) agyTaskObserver.observe(root, { childList: true, subtree: true, characterData: true });
  }

  function agyTaskCardDispose() {
    if (agyTaskClock) {
      clearInterval(agyTaskClock);
      agyTaskClock = 0;
    }
    if (agyTaskTimer) {
      clearTimeout(agyTaskTimer);
      agyTaskTimer = 0;
    }
    if (agyTaskObserver) {
      agyTaskObserver.disconnect();
      agyTaskObserver = null;
    }
    agyTaskStartedAt = 0;
    agyTaskDrag = null;
    if (agyTaskEl) {
      agyTaskEl.remove();
      agyTaskEl = null;
    }
  }
