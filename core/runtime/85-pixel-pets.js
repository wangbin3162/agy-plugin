/**
 * Part 85: 输入框上方的像素宠物
 * 两只固定宠物，canvas 逐像素绘制；支持呼吸、眨眼和点击跳动。
 */
  const AG_PET_STAGE_ID = 'agy-pixel-pets';
  const AG_PET_GRID_W = 18;
  const AG_PET_GRID_H = 12;
  const AG_PET_PX = 4;
  const AG_PET_CANVAS_W = AG_PET_GRID_W * AG_PET_PX;
  const AG_PET_CANVAS_H = AG_PET_GRID_H * AG_PET_PX + 18;
  const AG_PET_STAGE_W = AG_PET_CANVAS_W * 2 + 4;
  const AG_PET_STAGE_H = AG_PET_CANVAS_H;
  const AG_PET_TICK_MS = 110;
  const AG_PET_LAYOUT_MS = 650;
  const AG_PET_BLINK_MS = 130;
  const AG_PET_HAPPY_MS = 780;

  const AG_PET_HEART = Object.freeze([
    '.rr.rr.',
    'rrrrrrr',
    '.rrrrr.',
    '..rrr..',
    '...r...'
  ]);

  const AG_PET_SPECS = Object.freeze([
    Object.freeze({
      id: 'clawd',
      nameZh: '小钳',
      nameEn: 'Clawd',
      phase: 0.35,
      palette: Object.freeze({
        b: '#d97757',
        s: '#b65f45',
        h: '#f0b79e',
        o: '#181614',
        r: '#ff5d8f'
      }),
      rows: Object.freeze([
        '..................',
        '.....bbbbbbbb.....',
        '....bbbbbbbbbb....',
        '....bboobboobb....',
        '....bbbbbbbbbb....',
        '...bbbbbbbbbbbb...',
        '..bbbbbbbbbbbbbb..',
        '.bb.bbbbbbbbbb.bb.',
        '.bb..bbbbbbbb..bb.',
        '....bbbbbbbbbb....',
        '....bb..bb..bb....',
        '....ss..ss..ss....'
      ])
    }),
    Object.freeze({
      id: 'cat',
      nameZh: '紫团',
      nameEn: 'Mochi',
      phase: 2.1,
      palette: Object.freeze({
        b: '#947fd6',
        s: '#735fbd',
        h: '#cabaff',
        o: '#181614',
        r: '#ff5d8f'
      }),
      rows: Object.freeze([
        '..s..........s....',
        '..bb........bb....',
        '..bbb......bbb....',
        '..bbbbbbbbbbbb....',
        '..bboobbbboobb....',
        '..bbbbbbbbbbbb....',
        '..bbbbbbbbbbbb....',
        '...bbbbbbbbbbbb...',
        '...bb..bb..bb.bb..',
        '...ss..ss..ss.bb..',
        '..............bb..',
        '..................'
      ])
    })
  ]);

  let agPetStageEl = null;
  let agPetTickTimer = null;
  let agPetLayoutTimer = null;
  let agPetLayoutPending = null;
  let agPetTickPending = null;
  let agPetPets = [];
  let agPetDisposed = true;

  function agPetClamp(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  }

  function agPetSpecById(id) {
    for (let i = 0; i < AG_PET_SPECS.length; i++) {
      if (AG_PET_SPECS[i].id === id) return AG_PET_SPECS[i];
    }
    return null;
  }

  function agPetFrameRows(id, options = {}) {
    const spec = typeof id === 'string' ? agPetSpecById(id) : id;
    if (!spec) return [];
    const closed = Boolean(options.blink || options.happy);
    return spec.rows.map((row) => (closed ? row.replace(/o/g, 's') : row));
  }

  function agPetComputePosition(composerRect, viewport, stageSize) {
    const vw = Number(viewport && viewport.width) || 0;
    const vh = Number(viewport && viewport.height) || 0;
    const sw = Number(stageSize && stageSize.width) || AG_PET_STAGE_W;
    const sh = Number(stageSize && stageSize.height) || AG_PET_STAGE_H;
    if (!composerRect || vw <= 0 || vh <= 0) return { visible: false, left: 0, top: 0 };
    const margin = 8;
    const maxLeft = Math.max(margin, vw - sw - margin);
    const maxTop = Math.max(margin, vh - sh - margin);
    const left = agPetClamp(Number(composerRect.right) - sw - 12, margin, maxLeft);
    const top = agPetClamp(Number(composerRect.top) - sh + 6, margin, maxTop);
    return {
      visible: true,
      left: Math.round(left),
      top: Math.round(top)
    };
  }

  function agPetIsHidden(el) {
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

  function agPetFindComposer() {
    let boxes = [];
    try {
      boxes = document.querySelectorAll(`[id="${SELECTORS.inputBoxId}"]`);
    } catch (e) {}
    let first = null;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (!box || agPetIsHidden(box)) continue;
      let rect = null;
      try {
        rect = box.getBoundingClientRect();
      } catch (e) {}
      if (!rect || Number(rect.width) <= 0 || Number(rect.height) <= 0) continue;
      if (!first) first = box;
      try {
        if (document.activeElement && box.contains && box.contains(document.activeElement)) return box;
      } catch (e) {}
    }
    return first;
  }

  function agPetSettingsOpen() {
    try {
      const pluginOpen = document.querySelector('[data-agy-plugin-settings-open="1"]');
      if (pluginOpen && !agPetIsHidden(pluginOpen)) return true;
      const modal = document.querySelector('.settings-modal-container[role="dialog"]');
      if (!modal || agPetIsHidden(modal)) return false;
      const rect = modal.getBoundingClientRect();
      return Boolean(rect && Number(rect.width) > 0 && Number(rect.height) > 0);
    } catch (e) {
      return false;
    }
  }

  function agPetSetupCanvas(pet) {
    const dpr = Math.max(1, Math.min(3, Number(window.devicePixelRatio) || 1));
    pet.dpr = dpr;
    try {
      pet.canvas.width = Math.round(AG_PET_CANVAS_W * dpr);
      pet.canvas.height = Math.round(AG_PET_CANVAS_H * dpr);
      if (pet.canvas.style) {
        pet.canvas.style.width = `${AG_PET_CANVAS_W}px`;
        pet.canvas.style.height = `${AG_PET_CANVAS_H}px`;
      }
      if (pet.ctx) {
        pet.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        pet.ctx.imageSmoothingEnabled = false;
      }
    } catch (e) {}
  }

  function agPetDrawMini(ctx, rows, scale, color, x, y, alpha) {
    if (!ctx || !rows || rows.length === 0) return;
    const oldAlpha = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
    ctx.globalAlpha = Number.isFinite(alpha) ? alpha : 1;
    ctx.fillStyle = color;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        if (row[c] === '.') continue;
        ctx.fillRect(x + c * scale, y + r * scale, scale, scale);
      }
    }
    ctx.globalAlpha = oldAlpha;
  }

  function agPetDrawPet(pet, now) {
    if (!pet || !pet.ctx) return;
    const ctx = pet.ctx;
    const spec = pet.spec;
    const palette = spec.palette;
    const happy = now < pet.happyUntil;
    const blink = !happy && now < pet.blinkUntil;
    const seconds = now / 1000;
    const bob = Math.round(Math.sin(seconds * 1.8 + spec.phase) * 1.4);
    const progress = happy ? Math.max(0, Math.min(1, 1 - (pet.happyUntil - now) / AG_PET_HAPPY_MS)) : 0;
    const hop = happy ? Math.sin(progress * Math.PI) * 7 : 0;
    const x = spec.id === 'cat' ? (Math.sin(seconds * 1.1 + spec.phase) > 0 ? 0 : -1) : 0;
    const y = 14 + bob - Math.round(hop);

    ctx.clearRect(0, 0, AG_PET_CANVAS_W, AG_PET_CANVAS_H);

    const shadowWidth = 48 - hop * 2.4;
    ctx.save();
    ctx.globalAlpha = Math.max(0.06, 0.22 - hop * 0.016);
    ctx.fillStyle = '#141413';
    if (typeof ctx.ellipse === 'function') {
      ctx.beginPath();
      ctx.ellipse(AG_PET_CANVAS_W / 2, AG_PET_CANVAS_H - 3, shadowWidth / 2, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect((AG_PET_CANVAS_W - shadowWidth) / 2, AG_PET_CANVAS_H - 5, shadowWidth, 4);
    }
    ctx.restore();

    const rows = agPetFrameRows(spec, { blink, happy });
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (ch === '.' || !palette[ch]) continue;
        ctx.fillStyle = palette[ch];
        ctx.fillRect(x + c * AG_PET_PX, y + r * AG_PET_PX, AG_PET_PX, AG_PET_PX);
      }
    }

    if (happy) {
      const mouth = spec.id === 'cat'
        ? [[8, 7], [9, 7], [7, 8], [10, 8]]
        : [[8, 5], [9, 5], [7, 6], [10, 6]];
      ctx.fillStyle = palette.s;
      for (let i = 0; i < mouth.length; i++) {
        ctx.fillRect(x + mouth[i][0] * AG_PET_PX, y + mouth[i][1] * AG_PET_PX, AG_PET_PX, AG_PET_PX);
      }
      agPetDrawMini(ctx, AG_PET_HEART, 2, palette.r, AG_PET_CANVAS_W / 2 - 5, 6 - Math.round(Math.sin(progress * Math.PI) * 4), 1 - progress * 0.7);
    }
  }

  function agPetDrawAll() {
    const now = Date.now();
    for (let i = 0; i < agPetPets.length; i++) agPetDrawPet(agPetPets[i], now);
  }

  function agPetPoke(pet) {
    if (!pet || agPetDisposed) return;
    const now = Date.now();
    pet.happyUntil = now + AG_PET_HAPPY_MS;
    pet.pokes += 1;
    agPetDrawPet(pet, now);
    window.__agy_pixel_pets_last = { id: pet.spec.id, at: now, count: pet.pokes };
  }

  function agPetEnsureStage() {
    let stage = document.getElementById(AG_PET_STAGE_ID);
    if (stage && stage.__agyPetPets) {
      agPetStageEl = stage;
      agPetPets = stage.__agyPetPets;
      return stage;
    }
    if (stage) stage.remove();

    stage = document.createElement('div');
    stage.id = AG_PET_STAGE_ID;
    stage.className = 'agy-pixel-pets';
    stage.setAttribute('role', 'group');
    stage.setAttribute('aria-label', MODULES.i18n === false ? 'Pixel pets' : '像素宠物');
    stage.setAttribute('data-visible', '0');
    stage.setAttribute('aria-hidden', 'true');

    const pets = [];
    for (let i = 0; i < AG_PET_SPECS.length; i++) {
      const spec = AG_PET_SPECS[i];
      const name = MODULES.i18n === false ? spec.nameEn : spec.nameZh;
      const petEl = document.createElement('div');
      petEl.className = 'agy-pixel-pet';
      petEl.setAttribute('data-pet', spec.id);
      petEl.setAttribute('role', 'button');
      petEl.setAttribute('tabindex', '0');
      petEl.setAttribute('aria-label', MODULES.i18n === false ? `Play with ${name}` : `和${name}玩`);
      petEl.setAttribute('title', name);

      const canvas = document.createElement('canvas');
      canvas.className = 'agy-pixel-pet-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      petEl.appendChild(canvas);

      const pet = {
        spec,
        el: petEl,
        canvas,
        ctx: typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null,
        dpr: 1,
        nextBlink: Date.now() + 1800 + i * 900 + Math.round(Math.random() * 1800),
        blinkUntil: 0,
        happyUntil: 0,
        pokes: 0
      };
      agPetSetupCanvas(pet);
      petEl.addEventListener('click', () => agPetPoke(pet));
      petEl.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        if (typeof ev.preventDefault === 'function') ev.preventDefault();
        agPetPoke(pet);
      });
      stage.appendChild(petEl);
      pets.push(pet);
    }

    stage.__agyPetPets = pets;
    document.body.appendChild(stage);
    agPetStageEl = stage;
    agPetPets = pets;
    return stage;
  }

  function agPetTick() {
    if (agPetDisposed || !agPetStageEl) return;
    const now = Date.now();
    const visible = agPetStageEl.getAttribute('data-visible') === '1';
    for (let i = 0; i < agPetPets.length; i++) {
      const pet = agPetPets[i];
      if (now >= pet.nextBlink) {
        pet.blinkUntil = now + AG_PET_BLINK_MS;
        pet.nextBlink = now + 2300 + Math.round(Math.random() * 3100);
      }
      if (visible && !document.hidden) agPetDrawPet(pet, now);
    }
  }

  function agPetSyncLayout() {
    if (agPetDisposed || !agPetStageEl) return;
    const composer = agPetSettingsOpen() ? null : agPetFindComposer();
    if (!composer) {
      if (agPetStageEl.getAttribute('data-visible') !== '0') {
        agPetStageEl.setAttribute('data-visible', '0');
        agPetStageEl.setAttribute('aria-hidden', 'true');
      }
      return;
    }
    let rect = null;
    try {
      rect = composer.getBoundingClientRect();
    } catch (e) {}
    const pos = agPetComputePosition(
      rect,
      { width: Number(window.innerWidth) || 0, height: Number(window.innerHeight) || 0 },
      { width: AG_PET_STAGE_W, height: AG_PET_STAGE_H }
    );
    if (!pos.visible) {
      agPetStageEl.setAttribute('data-visible', '0');
      agPetStageEl.setAttribute('aria-hidden', 'true');
      return;
    }
    const left = `${pos.left}px`;
    const top = `${pos.top}px`;
    if (agPetStageEl.style.left !== left) agPetStageEl.style.left = left;
    if (agPetStageEl.style.top !== top) agPetStageEl.style.top = top;
    const wasVisible = agPetStageEl.getAttribute('data-visible') === '1';
    agPetStageEl.setAttribute('data-visible', '1');
    agPetStageEl.removeAttribute('aria-hidden');
    if (!wasVisible) agPetDrawAll();
  }

  function agPetScheduleLayout() {
    if (agPetDisposed || agPetLayoutPending) return;
    agPetLayoutPending = setTimeout(() => {
      agPetLayoutPending = null;
      agPetSyncLayout();
    }, 60);
  }

  function agPetScheduleTick() {
    if (agPetDisposed || agPetTickPending) return;
    agPetTickPending = setTimeout(() => {
      agPetTickPending = null;
      agPetTick();
    }, 40);
  }

  function agyPixelPetsStart() {
    if (IS_SWARM_PLUGIN_FRAME || !ENABLED || !MODULES.pixelPets) return;
    if (typeof document === 'undefined' || !document.body) return;
    agyPixelPetsDispose();
    agPetDisposed = false;
    agPetEnsureStage();
    agPetSyncLayout();
    agPetTick();
    agPetTickTimer = setInterval(agPetTick, AG_PET_TICK_MS);
    agPetLayoutTimer = setInterval(agPetSyncLayout, AG_PET_LAYOUT_MS);
    window.addEventListener('resize', agPetScheduleLayout, { passive: true });
    window.addEventListener('scroll', agPetScheduleLayout, { passive: true, capture: true });
    document.addEventListener('visibilitychange', agPetScheduleTick);
    window.__agy_pixel_pets_active = true;
  }

  function agyPixelPetsDispose() {
    agPetDisposed = true;
    if (agPetTickTimer) {
      clearInterval(agPetTickTimer);
      agPetTickTimer = null;
    }
    if (agPetLayoutTimer) {
      clearInterval(agPetLayoutTimer);
      agPetLayoutTimer = null;
    }
    if (agPetLayoutPending) {
      clearTimeout(agPetLayoutPending);
      agPetLayoutPending = null;
    }
    if (agPetTickPending) {
      clearTimeout(agPetTickPending);
      agPetTickPending = null;
    }
    try {
      window.removeEventListener('resize', agPetScheduleLayout);
      window.removeEventListener('scroll', agPetScheduleLayout, true);
      document.removeEventListener('visibilitychange', agPetScheduleTick);
    } catch (e) {}
    if (agPetStageEl) {
      agPetStageEl.remove();
      agPetStageEl = null;
    } else {
      try {
        const stale = document.getElementById(AG_PET_STAGE_ID);
        if (stale) stale.remove();
      } catch (e) {}
    }
    agPetPets = [];
    delete window.__agy_pixel_pets_active;
  }

  window.__agy_pixel_pets_helpers = {
    specs: AG_PET_SPECS,
    frameRows: agPetFrameRows,
    computePosition: agPetComputePosition,
    stageSize: { width: AG_PET_STAGE_W, height: AG_PET_STAGE_H }
  };
