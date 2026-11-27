/**
 * Part 80: 对话侧边节点导航
 * 每个用户轮次对应一根短条；悬停显示用户提问、回答摘要和首条要点，点击滚动到该轮。
 */
  const AG_NAV_VIEW_SELECTOR = '[data-testid="conversation-view"]';
  const AG_NAV_USER_SELECTORS = [
    '[data-testid="user-message-content"]',
    '.agy-user-bubble',
    '[data-testid="user-message"]'
  ];
  const AG_NAV_USER_COMBINED = AG_NAV_USER_SELECTORS.join(', ');
  const AG_NAV_ASSISTANT_SELECTOR =
    '[data-markdown-root], .prose, .markdown, [data-testid="assistant-message-content"]';
  const AG_NAV_RAIL_CLASS = 'agy-turn-nav';
  const AG_NAV_ITEM_CLASS = 'agy-turn-nav-item';
  const AG_NAV_CARD_ID = 'agy-turn-nav-card';

  const navEntries = new Map();
  let navCardEl = null;
  let navTimer = null;
  let navObserver = null;
  let navShowTimer = null;
  let navHideTimer = null;
  let navScrollBound = false;
  let navRaf = 0;
  let navCardOwner = null;
  let navCardIndex = -1;

  function agNavNormalizeText(raw) {
    return String(raw || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function agNavTruncate(raw, max) {
    const s = agNavNormalizeText(raw);
    if (!s) return '';
    return s.length > max ? `${s.slice(0, Math.max(1, max - 1)).trim()}…` : s;
  }

  function agNavBarWidth(userText) {
    const len = agNavNormalizeText(userText).length;
    return Math.max(14, Math.min(30, 14 + Math.round(len / 5)));
  }

  function agNavBuildPreview({ userText, assistantText, bulletText } = {}) {
    const title = agNavTruncate(userText, 78) || '对话轮次';
    const body = agNavTruncate(assistantText, 150);
    const bullet = agNavTruncate(bulletText, 112);
    return { title, body, bullet, width: agNavBarWidth(userText) };
  }

  function agNavText(el) {
    if (!el) return '';
    return agNavNormalizeText(el.innerText != null ? el.innerText : el.textContent);
  }

  function agNavRect(el) {
    try {
      return el.getBoundingClientRect();
    } catch (e) {
      return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
    }
  }

  function agNavIsHidden(el) {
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

  function agNavGetScrollParent(el, view) {
    let cur = el && el.parentElement;
    while (cur && cur !== document.body) {
      try {
        if (typeof window.getComputedStyle === 'function') {
          const cs = window.getComputedStyle(cur);
          const oy = cs && cs.overflowY ? String(cs.overflowY) : '';
          if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && cur.scrollHeight > cur.clientHeight + 8) {
            return cur;
          }
        }
      } catch (e) {}
      cur = cur.parentElement;
    }
    return view;
  }

  function agNavFindAnchor(userEl, view, scrollParent) {
    let cur = userEl;
    while (cur && cur !== view && cur.parentElement && cur.parentElement !== scrollParent) {
      cur = cur.parentElement;
    }
    if (!cur || cur === scrollParent) return userEl;
    return cur;
  }

  function agNavCollectUsers(view) {
    const byAnchor = new Map();
    for (const selector of AG_NAV_USER_SELECTORS) {
      let els = [];
      try {
        els = Array.from(view.querySelectorAll(selector));
      } catch (e) {}
      for (const el of els) {
        if (!el || !view.contains(el)) continue;
        const scrollParent = agNavGetScrollParent(el, view);
        const anchor = agNavFindAnchor(el, view, scrollParent);
        const text = agNavText(el);
        const prev = byAnchor.get(anchor);
        if (!prev || text.length > prev.text.length) byAnchor.set(anchor, { el, anchor, text });
      }
    }
    return Array.from(byAnchor.values()).sort((a, b) => agNavRect(a.anchor).top - agNavRect(b.anchor).top);
  }

  function agNavAssistantFor(view, userEl, userTop, nextTop) {
    let candidates = [];
    try {
      candidates = Array.from(view.querySelectorAll(AG_NAV_ASSISTANT_SELECTOR));
    } catch (e) {}
    let best = null;
    let bestTop = Infinity;
    let bulletText = '';
    for (const el of candidates) {
      if (!el || !view.contains(el) || (userEl.contains && userEl.contains(el))) continue;
      if (el.closest && el.closest(AG_NAV_USER_COMBINED)) continue;
      const top = agNavRect(el).top;
      if (top <= userTop + 2) continue;
      if (nextTop && top >= nextTop - 2) continue;
      let text = agNavText(el);
      try {
        const paragraph = el.querySelector('p');
        if (paragraph) {
          const paragraphText = agNavText(paragraph);
          if (paragraphText) text = paragraphText;
        }
      } catch (e) {}
      if (!text) continue;
      if (top < bestTop) {
        best = text;
        bestTop = top;
        bulletText = '';
        try {
          const li = el.querySelector('li');
          if (li) bulletText = agNavText(li);
        } catch (e) {}
      }
    }
    return { text: best || '', bullet: bulletText };
  }

  function agNavCollectTurns(view) {
    const users = agNavCollectUsers(view);
    return users.map((user, index) => {
      const preview = agNavBuildPreview({ userText: user.text });
      return {
        index,
        anchor: user.anchor,
        userEl: user.el,
        userText: user.text,
        title: preview.title,
        body: '',
        bullet: '',
        width: preview.width
      };
    });
  }

  function agNavEnsureCard() {
    if (navCardEl && navCardEl.isConnected) return navCardEl;
    let card = document.getElementById(AG_NAV_CARD_ID);
    if (!card) {
      card = document.createElement('div');
      card.id = AG_NAV_CARD_ID;
      card.className = 'agy-turn-nav-card';
      card.setAttribute('role', 'tooltip');
      document.body.appendChild(card);
    }
    navCardEl = card;
    return card;
  }

  function agNavHideCard() {
    if (navShowTimer) {
      clearTimeout(navShowTimer);
      navShowTimer = null;
    }
    if (navCardEl) navCardEl.removeAttribute('data-visible');
    navCardOwner = null;
    navCardIndex = -1;
  }

  function agNavPositionCard(entry, index) {
    const card = agNavEnsureCard();
    const btn = entry.rail.querySelector(`[data-turn-index="${index}"]`);
    if (!btn) return;
    const railRect = agNavRect(entry.rail);
    const itemRect = agNavRect(btn);
    const cardWidth = 340;
    let left = railRect.right + 14;
    const viewportW = Number(window.innerWidth) || 0;
    if (viewportW > 0 && left + cardWidth > viewportW - 12) left = Math.max(8, railRect.left - cardWidth - 14);
    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(itemRect.top + itemRect.height / 2)}px`;
  }

  function agNavShowCard(entry, index) {
    const turn = entry.turns[index];
    if (!turn) return;
    const userTop = agNavRect(turn.userEl).top;
    const next = entry.turns[index + 1];
    const nextTop = next ? agNavRect(next.anchor).top : 0;
    const assistant = agNavAssistantFor(entry.view, turn.userEl, userTop, nextTop);
    const preview = agNavBuildPreview({
      userText: turn.userText,
      assistantText: assistant.text,
      bulletText: assistant.bullet
    });
    turn.body = preview.body;
    turn.bullet = preview.bullet;
    const card = agNavEnsureCard();
    card.textContent = '';
    const title = document.createElement('div');
    title.className = 'agy-turn-nav-card-title';
    title.textContent = preview.title;
    card.appendChild(title);
    if (preview.body) {
      const body = document.createElement('div');
      body.className = 'agy-turn-nav-card-body';
      body.textContent = preview.body;
      card.appendChild(body);
    }
    if (preview.bullet) {
      const bullet = document.createElement('div');
      bullet.className = 'agy-turn-nav-card-bullet';
      bullet.textContent = `• ${preview.bullet}`;
      card.appendChild(bullet);
    }
    agNavPositionCard(entry, index);
    card.setAttribute('data-visible', '1');
    navCardOwner = entry;
    navCardIndex = index;
  }

  function agNavScheduleShow(entry, index) {
    if (navHideTimer) {
      clearTimeout(navHideTimer);
      navHideTimer = null;
    }
    if (navShowTimer) clearTimeout(navShowTimer);
    navShowTimer = setTimeout(() => {
      navShowTimer = null;
      agNavShowCard(entry, index);
    }, 60);
  }

  function agNavScheduleHide() {
    if (navShowTimer) {
      clearTimeout(navShowTimer);
      navShowTimer = null;
    }
    if (navHideTimer) clearTimeout(navHideTimer);
    navHideTimer = setTimeout(() => {
      navHideTimer = null;
      agNavHideCard();
    }, 120);
  }

  function agNavScrollTo(entry, index) {
    const turn = entry.turns[index];
    if (!turn || !turn.anchor) return;
    try {
      if (typeof turn.anchor.scrollIntoView === 'function') {
        turn.anchor.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } catch (e) {}
    agNavUpdateActive(entry, index);
  }

  function agNavRebuildItems(entry) {
    const rail = entry.rail;
    rail.textContent = '';
    for (const turn of entry.turns) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = AG_NAV_ITEM_CLASS;
      btn.setAttribute('data-turn-index', String(turn.index));
      btn.setAttribute('aria-label', `第 ${turn.index + 1} 轮：${turn.title}`);
      const bar = document.createElement('span');
      bar.className = 'agy-turn-nav-bar';
      bar.style.width = `${turn.width}px`;
      btn.appendChild(bar);
      btn.addEventListener('mouseenter', () => agNavScheduleShow(entry, turn.index));
      btn.addEventListener('mouseleave', agNavScheduleHide);
      btn.addEventListener('focus', () => agNavScheduleShow(entry, turn.index));
      btn.addEventListener('blur', agNavScheduleHide);
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        agNavScrollTo(entry, turn.index);
      });
      rail.appendChild(btn);
    }
  }

  function agNavPositionRail(entry) {
    const rect = agNavRect(entry.view);
    const viewportH = Number(window.innerHeight) || 0;
    const offscreen = viewportH > 0 && (rect.bottom < 0 || rect.top > viewportH);
    if (rect.width < 160 || rect.height < 160 || offscreen) {
      entry.rail.style.display = 'none';
      return;
    }
    entry.rail.style.display = 'flex';
    entry.rail.style.left = `${Math.max(6, Math.round(rect.left + 6))}px`;
    entry.rail.style.top = `${Math.round(rect.top + rect.height / 2)}px`;
  }

  function agNavUpdateActive(entry, forcedIndex) {
    const rect = agNavRect(entry.view);
    const threshold = rect.top + Math.min(260, Math.max(80, rect.height * 0.36));
    let active = forcedIndex;
    if (typeof active !== 'number') {
      active = -1;
      for (let i = 0; i < entry.turns.length; i++) {
        if (agNavRect(entry.turns[i].anchor).top <= threshold) active = i;
      }
      if (active < 0) active = 0;
    }
    const items = entry.rail.querySelectorAll(`.${AG_NAV_ITEM_CLASS}`);
    for (let i = 0; i < items.length; i++) {
      if (i === active) items[i].setAttribute('data-active', '1');
      else items[i].removeAttribute('data-active');
    }
    entry.active = active;
    if (navCardOwner === entry && navCardIndex === active) agNavPositionCard(entry, active);
  }

  function agNavEnsureView(view) {
    if (!view || agNavIsHidden(view)) return false;
    const turns = agNavCollectTurns(view);
    let entry = navEntries.get(view);
    if (turns.length < 2) {
      if (entry) {
        entry.rail.remove();
        navEntries.delete(view);
      }
      return false;
    }
    if (!entry) {
      const rail = document.createElement('div');
      rail.className = AG_NAV_RAIL_CLASS;
      rail.setAttribute('role', 'navigation');
      rail.setAttribute('aria-label', '对话轮次导航');
      document.body.appendChild(rail);
      entry = { view, rail, turns: [], sig: '', active: -1 };
      navEntries.set(view, entry);
    }
    const sig = turns.map((t) => `${t.title}|${t.width}`).join('##');
    if (sig !== entry.sig) {
      entry.sig = sig;
      entry.turns = turns;
      agNavRebuildItems(entry);
    } else {
      entry.turns = turns;
    }
    if (navCardOwner === entry && navCardIndex >= 0) agNavShowCard(entry, navCardIndex);
    agNavPositionRail(entry);
    agNavUpdateActive(entry);
    return true;
  }

  function agNavEnsureAll() {
    if (!document.body) return 0;
    let views = [];
    try {
      views = Array.from(document.querySelectorAll(AG_NAV_VIEW_SELECTOR));
    } catch (e) {}
    views = views.filter((view) => !views.some((other) => other !== view && other.contains && other.contains(view)));
    const seen = new Set();
    let count = 0;
    for (const view of views) {
      if (!view || seen.has(view)) continue;
      seen.add(view);
      if (agNavEnsureView(view)) count += 1;
    }
    for (const [view, entry] of navEntries.entries()) {
      if (!seen.has(view) || !view.isConnected) {
        entry.rail.remove();
        navEntries.delete(view);
        if (navCardOwner === entry) agNavHideCard();
      }
    }
    if (count > 0) document.body.setAttribute('data-agy-turn-nav', '1');
    else document.body.removeAttribute('data-agy-turn-nav');
    window.__agy_turn_nav_count = count;
    return count;
  }

  function agNavOnScroll() {
    if (navRaf) return;
    navRaf = requestAnimationFrame(() => {
      navRaf = 0;
      for (const entry of navEntries.values()) {
        agNavPositionRail(entry);
        agNavUpdateActive(entry);
      }
    });
  }

  function agNavBindGlobal() {
    if (navScrollBound) return;
    navScrollBound = true;
    window.addEventListener('scroll', agNavOnScroll, { passive: true, capture: true });
    window.addEventListener('resize', agNavOnScroll, { passive: true });
  }

  function agNavStart() {
    agNavBindGlobal();
    try {
      document.querySelectorAll(`.${AG_NAV_RAIL_CLASS}, #${AG_NAV_CARD_ID}`).forEach((el) => el.remove());
    } catch (e) {}
    if (document.body) document.body.removeAttribute('data-agy-turn-nav');
    navEntries.clear();
    navCardEl = null;
    agNavEnsureAll();
    if (!navTimer) {
      navTimer = setInterval(() => {
        try {
          agNavEnsureAll();
        } catch (e) {}
      }, 1500);
    }
    if (typeof MutationObserver !== 'undefined' && document.body && !navObserver) {
      let scheduled = false;
      navObserver = new MutationObserver(() => {
        if (scheduled) return;
        scheduled = true;
        setTimeout(() => {
          scheduled = false;
          try {
            agNavEnsureAll();
          } catch (e) {}
        }, 350);
      });
      navObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  function agNavDispose() {
    if (navTimer) {
      clearInterval(navTimer);
      navTimer = null;
    }
    if (navObserver) {
      navObserver.disconnect();
      navObserver = null;
    }
    if (navShowTimer) {
      clearTimeout(navShowTimer);
      navShowTimer = null;
    }
    if (navHideTimer) {
      clearTimeout(navHideTimer);
      navHideTimer = null;
    }
    if (navScrollBound) {
      try {
        window.removeEventListener('scroll', agNavOnScroll, true);
        window.removeEventListener('resize', agNavOnScroll);
      } catch (e) {}
      navScrollBound = false;
    }
    if (navRaf && typeof cancelAnimationFrame === 'function') {
      try {
        cancelAnimationFrame(navRaf);
      } catch (e) {}
      navRaf = 0;
    }
    for (const entry of navEntries.values()) entry.rail.remove();
    navEntries.clear();
    window.__agy_turn_nav_count = 0;
    if (navCardEl) navCardEl.remove();
    navCardEl = null;
    if (document.body) document.body.removeAttribute('data-agy-turn-nav');
  }

  window.__agy_turn_nav_helpers = {
    normalizeText: agNavNormalizeText,
    truncate: agNavTruncate,
    barWidth: agNavBarWidth,
    buildPreview: agNavBuildPreview
  };
  window.__agy_turn_nav_count = 0;
