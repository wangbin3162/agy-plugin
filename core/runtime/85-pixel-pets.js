/**
 * Part 85: 输入框上方的像素宠物
 * 两只固定宠物，canvas 逐像素绘制。
 *
 * 像素语法参考 Claude Clawd 的 16×10 无描边方块造型（仅供风格对齐，代码为独立实现）：
 * - Clawd：12×8 方形身体 + 两侧 2×2 小钳 + 4 条细腿 + 1×2 竖瞳
 * - Mochi：尖耳 + 12×7 身体 + 右侧尾巴 + 4 条细腿
 *
 * 交互：
 * - 指针拖拽（阈值、抓取、眼神跟随、拖拽旋转与悬空姿态）
 * - 松手抛掷（重力、空气阻尼、二次弹跳、落地压扁与尘土）
 * - 拖到同伴头顶松手可叠放，拖动底座会带着上层一起走
 * - 点击递进互动（开心 -> 扭动 -> 歪头 -> 惊讶 -> 生气）
 * - 长按抚摸、右键投喂甜甜圈、Alt+左键热咖啡
 * - 拖拽经过同伴时的让路 / 撞飞反应，短暂停留后自行回到输入框上方
 */
  const AG_PET_STAGE_ID = 'agy-pixel-pets';
  const AG_PET_GRID_W = 24;
  const AG_PET_GRID_H = 22;
  const AG_PET_PX = 3;
  const AG_PET_CANVAS_W = AG_PET_GRID_W * AG_PET_PX;
  const AG_PET_CANVAS_H = AG_PET_GRID_H * AG_PET_PX;
  const AG_PET_ART_OX = 4;
  const AG_PET_ART_OY = 11;
  const AG_PET_STAGE_W = AG_PET_CANVAS_W * 2 + 4;
  const AG_PET_STAGE_H = AG_PET_CANVAS_H;
  const AG_PET_STAGE_SHIFT_X = 28;
  const AG_PET_SLOT_W = AG_PET_CANVAS_W + 4;
  const AG_PET_STACK_STEP = 26;
  const AG_PET_STACK_TOL_X = 30;
  const AG_PET_STACK_TOL_Y = 22;
  const AG_PET_TICK_MS = 100;
  const AG_PET_LAYOUT_MS = 650;
  const AG_PET_OCCLUSION_MS = 200;
  const AG_PET_BLINK_MS = 130;
  const AG_PET_PET_HOLD_MS = 360;
  const AG_PET_DRAG_THRESHOLD = 5;
  const AG_PET_GRAVITY = 0.44;
  const AG_PET_AIR_DRAG = 0.988;
  const AG_PET_BOUNCE = 0.36;
  const AG_PET_MAX_BOUNCES = 2;
  const AG_PET_AWAY_MS = 2600;
  const AG_PET_POKE_WINDOW_MS = 4500;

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
        o: '#141413',
        r: '#ff5d8f'
      }),
      art: Object.freeze({
        kind: 'clawd',
        body: Object.freeze({ x: 2, y: 0, w: 12, h: 8 }),
        eyes: Object.freeze({ xs: Object.freeze([4, 11]), y: 2 }),
        mouth: Object.freeze({ x: 7, y: 5 }),
        legs: Object.freeze({ xs: Object.freeze([3, 5, 10, 12]), y: 8, h: 2 }),
        claws: Object.freeze({ xs: Object.freeze([0, 14]), y: 5 }),
        ears: null,
        tail: null
      }),
      rows: Object.freeze([
        '................',
        '..bbbbbbbbbbbb..',
        '..bbobbbbbobbb..',
        '..bbobbbbbobbb..',
        '..bbbbbbbbbbbb..',
        'bbbbbbbssbbbbbbb',
        'bbbbbbbbbbbbbbbb',
        '..bbbbbbbbbbbb..',
        '...b.b....b.b...',
        '...b.b....b.b...'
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
        o: '#141413',
        r: '#ff5d8f'
      }),
      art: Object.freeze({
        kind: 'cat',
        body: Object.freeze({ x: 2, y: 1, w: 12, h: 7 }),
        eyes: Object.freeze({ xs: Object.freeze([4, 11]), y: 3 }),
        mouth: Object.freeze({ x: 7, y: 5 }),
        legs: Object.freeze({ xs: Object.freeze([3, 5, 10, 12]), y: 8, h: 2 }),
        claws: null,
        ears: Object.freeze({ xs: Object.freeze([2, 13]), y: 0 }),
        tail: Object.freeze({ x: 15, y: 3 })
      }),
      rows: Object.freeze([
        '..b..........b..',
        '..bbbbbbbbbbbb..',
        '..bbbbbbbbbbbb..',
        '..bbobbbbbobbb.s',
        '..bbobbbbbobbb.b',
        '..bbbbbssbbbbb.b',
        '..bbbbbbbbbbbbbb',
        '..bbbbbbbbbbbb..',
        '...b.b....b.b...',
        '...b.b....b.b...'
      ])
    })
  ]);

  /** 互动小图标（行数据 + 调色板） */
  const AG_PET_GLYPHS = Object.freeze({
    heart: Object.freeze({ rows: AG_PET_HEART, scale: 2, palette: Object.freeze({ r: '#ff5d8f' }) }),
    spark: Object.freeze({
      rows: Object.freeze(['..y..', 'y.y.y', '..y..']),
      scale: 2,
      palette: Object.freeze({ y: '#f0b429' })
    }),
    note: Object.freeze({
      rows: Object.freeze(['..kk', '..k.', '.kk.', 'kk..']),
      scale: 2,
      palette: Object.freeze({ k: '#4a453f' })
    }),
    q: Object.freeze({
      rows: Object.freeze(['.oo.', 'o..o', '.oo.', '..o.']),
      scale: 2,
      palette: Object.freeze({ o: '#4a453f' })
    }),
    bang: Object.freeze({
      rows: Object.freeze(['o', 'o', 'o', '.', 'o']),
      scale: 2,
      palette: Object.freeze({ o: '#d64545' })
    }),
    vein: Object.freeze({
      rows: Object.freeze(['r.r.r', '.rrr.', '..r..', '.rrr.', 'r.r.r']),
      scale: 2,
      palette: Object.freeze({ r: '#d64545' })
    }),
    donut: Object.freeze({
      rows: Object.freeze(['.ppp.', 'pww.p', 'p..pp', 'p..pp', '.ppp.']),
      scale: 2,
      palette: Object.freeze({ p: '#c98b5e', w: '#f6e0c8' })
    }),
    coffee: Object.freeze({
      rows: Object.freeze(['.s.s.', '.mmm.', '.www.', '.www.', '..w..']),
      scale: 2,
      palette: Object.freeze({ s: '#b9b3ab', m: '#8a5a3b', w: '#f3ede6' })
    })
  });

  const AG_PET_EXPR = Object.freeze({
    idle: Object.freeze({ eyes: 'open', mouth: 'flat' }),
    glance: Object.freeze({ eyes: 'look', mouth: 'flat' }),
    happy: Object.freeze({ eyes: 'happy', mouth: 'smile', blush: true }),
    pet: Object.freeze({ eyes: 'happy', mouth: 'smile', blush: true }),
    feed: Object.freeze({ eyes: 'happy', mouth: 'open', blush: true }),
    jiggle: Object.freeze({ eyes: 'happy', mouth: 'smile' }),
    tilt: Object.freeze({ eyes: 'half', mouth: 'flat' }),
    wow: Object.freeze({ eyes: 'wide', mouth: 'open' }),
    sulk: Object.freeze({ eyes: 'angry', mouth: 'flat' }),
    dangle: Object.freeze({ eyes: 'wide', mouth: 'open' }),
    land: Object.freeze({ eyes: 'half', mouth: 'flat' }),
    walk: Object.freeze({ eyes: 'open', mouth: 'flat' })
  });

  let agPetStageEl = null;
  let agPetTickTimer = null;
  let agPetLayoutTimer = null;
  let agPetOcclusionTimer = null;
  let agPetLayoutPending = null;
  let agPetTickPending = null;
  let agPetPets = [];
  let agPetDisposed = true;
  let agPetMotion = false;
  let agPetMotionFrame = null;
  let agPetMotionLast = 0;
  let agPetLastGazeAt = 0;
  let agPetReducedCache = null;
  let agPetReducedAt = 0;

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
    const left = agPetClamp(Number(composerRect.right) - sw - 12 + AG_PET_STAGE_SHIFT_X, margin, maxLeft);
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

  /**
   * 宠物舞台与宿主浮层重叠时让位。
   * 只针对对话框、浮层卡片这类需要抢占点击的元素；
   * 输入框工具栏按钮本就在宠物下方，属于正常共存，不算遮挡。
   */
  const AG_PET_OVERLAY_SELECTOR = [
    '[role="dialog"]',
    '[role="alertdialog"]',
    '[aria-modal="true"]',
    '[data-radix-popper-content-wrapper]',
    '[data-base-ui-portal]'
  ].join(',');

  function agPetHitsHostTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    if (typeof el.closest !== 'function') return false;
    try {
      if (el.closest(`#${AG_PET_STAGE_ID}`)) return false;
      if (el.classList && el.classList.contains('agy-pixel-pet')) return false;
    } catch (e) {}
    try {
      return Boolean(el.closest(AG_PET_OVERLAY_SELECTOR));
    } catch (e) {
      return false;
    }
  }

  function agPetIsOccludedByHost() {
    if (!agPetStageEl || typeof document.elementFromPoint !== 'function') return false;
    let rect = null;
    try {
      rect = agPetStageEl.getBoundingClientRect();
    } catch (e) {}
    if (!rect || Number(rect.width) <= 0 || Number(rect.height) <= 0) return false;
    const vw = Number(window.innerWidth) || 0;
    const vh = Number(window.innerHeight) || 0;
    const points = [
      [rect.left + rect.width / 2, rect.top + rect.height / 2],
      [rect.left + rect.width * 0.25, rect.top + rect.height * 0.6],
      [rect.left + rect.width * 0.75, rect.top + rect.height * 0.6]
    ];
    for (let i = 0; i < points.length; i++) {
      const x = points[i][0];
      const y = points[i][1];
      if (x < 0 || y < 0 || x > vw || y > vh) continue;
      let hit = null;
      try {
        hit = document.elementFromPoint(x, y);
      } catch (e) {}
      if (agPetHitsHostTarget(hit)) return true;
    }
    return false;
  }

  function agPetApplyOcclusion() {
    if (!agPetStageEl) return;
    if (agPetStageEl.getAttribute('data-visible') !== '1') {
      if (agPetStageEl.getAttribute('data-occluded') !== null) agPetStageEl.removeAttribute('data-occluded');
      return;
    }
    const occluded = agPetIsOccludedByHost();
    const next = occluded ? '1' : null;
    const prev = agPetStageEl.getAttribute('data-occluded');
    if (next) {
      if (prev !== next) agPetStageEl.setAttribute('data-occluded', next);
    } else if (prev !== null) {
      agPetStageEl.removeAttribute('data-occluded');
    }
  }

  function agPetReducedMotion() {
    const now = Date.now();
    if (agPetReducedCache !== null && now - agPetReducedAt < 4000) return agPetReducedCache;
    agPetReducedAt = now;
    agPetReducedCache = false;
    try {
      if (typeof window.matchMedia === 'function') {
        const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        agPetReducedCache = Boolean(mq && mq.matches);
      }
    } catch (e) {}
    return agPetReducedCache;
  }

  function agPetRequestFrame(fn) {
    try {
      if (typeof window.requestAnimationFrame === 'function') {
        return { raf: true, id: window.requestAnimationFrame(fn) };
      }
    } catch (e) {}
    return { raf: false, id: setTimeout(() => fn(Date.now()), 16) };
  }

  function agPetCancelFrame(handle) {
    if (!handle) return;
    try {
      if (handle.raf && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(handle.id);
      } else {
        clearTimeout(handle.id);
      }
    } catch (e) {}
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

  /* ───────────────────────────── 舞台与位移 ───────────────────────────── */

  function agPetParsePx(value) {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
  }

  function agPetStageOrigin() {
    let left = agPetStageEl && agPetStageEl.style ? agPetParsePx(agPetStageEl.style.left) : 0;
    let top = agPetStageEl && agPetStageEl.style ? agPetParsePx(agPetStageEl.style.top) : 0;
    if (!left && !top && agPetStageEl && typeof agPetStageEl.getBoundingClientRect === 'function') {
      try {
        const rect = agPetStageEl.getBoundingClientRect();
        left = Number(rect.left) || 0;
        top = Number(rect.top) || 0;
      } catch (e) {}
    }
    return { left, top };
  }

  /**
   * 当前宠物允许的偏移范围：以舞台锚点为原点，限制在视口内。
   * maxY 同时也是拖拽松手后的地面偏移。
   */
  function agPetBounds(pet) {
    const vw = Number(window.innerWidth) || 0;
    const vh = Number(window.innerHeight) || 0;
    const origin = agPetStageOrigin();
    const margin = 8;
    const originX = origin.left + pet.index * AG_PET_SLOT_W;
    const originY = origin.top;
    const minX = margin - originX;
    const maxX = Math.max(minX, vw - AG_PET_CANVAS_W - margin - originX);
    const minY = margin - originY;
    const maxY = Math.max(minY, vh - AG_PET_CANVAS_H - margin - originY);
    return { minX, maxX, minY, maxY };
  }

  function agPetVisualRot(pet, now) {
    if (pet.dragging) return pet.dragRot || 0;
    if (pet.flying) return pet.rot || 0;
    if (agPetReducedMotion()) return 0;
    const pose = agPetResolvePose(pet, now);
    if (pose === 'tilt') return -9;
    if (pose === 'jiggle') return Math.sin(now / 55) * 5;
    if (pose === 'sulk') return Math.sin(now / 75) * 1.6;
    return 0;
  }

  function agPetVisualSquash(pet, now) {
    let sx = 1;
    let sy = 1;
    if (pet.flying) {
      sy *= 1 + Math.min(0.14, Math.abs(pet.vy) * 0.012);
      sx *= 1 - Math.min(0.08, Math.abs(pet.vy) * 0.006);
    }
    if (pet.squashAt) {
      const t = (now - pet.squashAt) / Math.max(1, pet.squashMs);
      if (t >= 0 && t < 1) {
        const e = 1 - t;
        sy *= 1 - pet.squashAmp * e;
        sx *= 1 + pet.squashAmp * 0.7 * e;
      } else {
        pet.squashAt = 0;
      }
    }
    if (!agPetReducedMotion()) {
      const pose = agPetResolvePose(pet, now);
      if (pose === 'jiggle') sy *= 1.04;
    }
    return { sx, sy };
  }

  function agPetApplyDom(pet, now) {
    if (!pet || !pet.el) return;
    const x = Math.round(pet.offsetX * 10) / 10;
    const y = Math.round(pet.offsetY * 10) / 10;
    const move = `translate3d(${x}px, ${y}px, 0)`;
    if (pet.el.style && pet.el.style.transform !== move) pet.el.style.transform = move;

    const rot = agPetVisualRot(pet, now);
    const sq = agPetVisualSquash(pet, now);
    let visual = '';
    if (Math.abs(rot) > 0.1 || Math.abs(sq.sx - 1) > 0.004 || Math.abs(sq.sy - 1) > 0.004) {
      visual = `rotate(${rot.toFixed(2)}deg) scale(${sq.sx.toFixed(3)}, ${sq.sy.toFixed(3)})`;
    }
    if (pet.canvas && pet.canvas.style && pet.canvas.style.transform !== visual) {
      pet.canvas.style.transform = visual;
    }
  }

  function agPetSetDraggingAttr(pet, on) {
    if (!pet || !pet.el || typeof pet.el.setAttribute !== 'function') return;
    if (on) pet.el.setAttribute('data-dragging', '1');
    else pet.el.removeAttribute('data-dragging');
  }

  /* ───────────────────────────── 绘制 ───────────────────────────── */

  function agPetResolvePose(pet, now) {
    if (pet.dragging) return 'dangle';
    if (pet.flying) return pet.airPose || 'dangle';
    if (pet.returning) return 'walk';
    if (pet.petting) return 'pet';
    if (pet.mode && pet.mode !== 'idle' && (!pet.modeUntil || now < pet.modeUntil)) return pet.mode;
    return 'idle';
  }

  function agPetFillGrid(ctx, color, x, y, w, h) {
    ctx.fillStyle = color;
    ctx.fillRect((AG_PET_ART_OX + x) * AG_PET_PX, (AG_PET_ART_OY + y) * AG_PET_PX, w * AG_PET_PX, h * AG_PET_PX);
  }

  function agPetDrawShadow(ctx, pet, alpha) {
    ctx.save();
    ctx.globalAlpha = agPetClamp(alpha, 0, 1);
    ctx.fillStyle = '#141413';
    const width = 40 - Math.min(12, Math.abs(pet.offsetY) * 0.35);
    if (typeof ctx.ellipse === 'function') {
      ctx.beginPath();
      ctx.ellipse(AG_PET_CANVAS_W / 2, AG_PET_CANVAS_H - 2, width / 2, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect((AG_PET_CANVAS_W - width) / 2, AG_PET_CANVAS_H - 4, width, 3);
    }
    ctx.restore();
  }

  /**
   * 按姿态返回身体矩形与各部件偏移。参考原版的整格挤压/拉伸语法，
   * 身体底边始终落在第 8 格附近，腿从第 8 格向下延伸。
   */
  function agPetPoseGeometry(spec, pose, now) {
    const a = spec.art;
    const geo = {
      body: { x: a.body.x, y: a.body.y, w: a.body.w, h: a.body.h },
      shadowRow: null,
      eyeDx: 0,
      eyeDy: 0,
      mouthDy: 0,
      legMode: 'stand',
      clawMode: 'stub',
      pawMode: 'none',
      earDy: 0,
      tailSway: 0
    };
    const toggle = Math.floor(now / 130) % 2;

    if (pose === 'happy' || pose === 'pet' || pose === 'feed') {
      if (toggle) {
        geo.body = { x: 1, y: 3, w: 14, h: 6 };
        geo.shadowRow = { x: 2, y: 2, w: 12 };
        geo.eyeDy = 3;
        geo.mouthDy = 3;
        geo.legMode = 'crouch';
        geo.earDy = 0;
      }
      geo.clawMode = 'up';
      geo.pawMode = 'up';
    } else if (pose === 'jiggle') {
      geo.legMode = 'flail';
      geo.clawMode = 'up';
      geo.pawMode = 'up';
      geo.earDy = toggle ? 1 : 0;
    } else if (pose === 'tilt') {
      geo.body = { x: a.body.x + 1, y: a.body.y, w: a.body.w - 1, h: a.body.h };
      geo.eyeDx = -1;
      geo.clawMode = 'front';
      geo.tailSway = 1;
    } else if (pose === 'wow') {
      geo.body = { x: a.body.x, y: a.body.y - 1, w: a.body.w, h: a.body.h + 1 };
      geo.eyeDy = -1;
      geo.mouthDy = -1;
      geo.clawMode = 'up';
      geo.pawMode = 'up';
    } else if (pose === 'sulk') {
      geo.body = { x: a.body.x + 1, y: a.body.y, w: a.body.w - 1, h: a.body.h };
      geo.eyeDx = -1;
      geo.legMode = 'tuck';
      geo.clawMode = 'front';
      geo.earDy = 1;
    } else if (pose === 'dangle') {
      geo.legMode = 'dangle';
      geo.clawMode = 'up';
      geo.pawMode = 'up';
      geo.earDy = -1;
    } else if (pose === 'walk') {
      geo.legMode = 'walk';
    } else if (pose === 'land') {
      geo.body = { x: a.body.x, y: 8, w: a.body.w, h: 2 };
      geo.eyeDy = 8;
      geo.mouthDy = 8;
      geo.legMode = 'none';
      geo.earDy = 7;
    } else if (pose === 'glance') {
      geo.tailSway = 1;
    }
    return geo;
  }

  function agPetDrawCatEars(ctx, spec, geo, p) {
    if (!spec.art.ears) return;
    const top = geo.body.y - 1 + geo.earDy;
    const xs = spec.art.ears.xs;
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i];
      const dir = i === 0 ? 1 : -1;
      agPetFillGrid(ctx, p.b, x, top, 1, 1);
      agPetFillGrid(ctx, p.b, x + (dir > 0 ? 0 : -1), top + 1, 2, 1);
    }
  }

  function agPetDrawCatTail(ctx, spec, geo, p) {
    const a = spec.art;
    if (!a.tail) return;
    const x = a.tail.x;
    const swayX = geo.tailSway ? 1 : 0;
    const y = geo.body.y + 2;
    agPetFillGrid(ctx, p.s, x + swayX, y, 1, 1);
    agPetFillGrid(ctx, p.b, x, y + 1, 1, 2);
    agPetFillGrid(ctx, p.b, x - 1, y + 3, 2, 1);
  }

  function agPetDrawClaws(ctx, spec, geo, pose, p) {
    const a = spec.art;
    if (a.claws) {
      const y = geo.clawMode === 'up' ? 1 : geo.clawMode === 'front' ? 6 : 5;
      for (let i = 0; i < a.claws.xs.length; i++) {
        const x = a.claws.xs[i];
        agPetFillGrid(ctx, p.b, x, y, 2, 2);
        agPetFillGrid(ctx, p.s, x, y + 1, 1, 1);
      }
      return;
    }
    if (geo.pawMode !== 'none') {
      const y = geo.body.y + 2;
      agPetFillGrid(ctx, p.b, 0, y, 1, 2);
      agPetFillGrid(ctx, p.b, 15, y, 1, 2);
      agPetFillGrid(ctx, p.s, 0, y + 1, 1, 1);
      agPetFillGrid(ctx, p.s, 15, y + 1, 1, 1);
    }
  }

  function agPetDrawLegs(ctx, spec, geo, pose, now, p) {
    const a = spec.art;
    const seconds = now / 1000;
    const walking = geo.legMode === 'walk';
    for (let i = 0; i < a.legs.xs.length; i++) {
      const baseX = a.legs.xs[i];
      let x = baseX;
      let y = a.legs.y;
      let h = a.legs.h;
      if (geo.legMode === 'none') continue;
      if (geo.legMode === 'crouch' || geo.legMode === 'tuck') {
        y = 9;
        h = 1;
      } else if (walking) {
        const up = Math.floor(seconds * 8 + i) % 2 === 0;
        y = up ? 9 : 8;
        h = up ? 1 : 2;
      } else if (geo.legMode === 'dangle') {
        x = baseX + Math.round(Math.sin(seconds * 7 + i * 1.6) * 1.2);
        y = 8;
        h = 3;
      } else if (geo.legMode === 'flail') {
        x = baseX + (i === 0 ? -1 : i === 3 ? 1 : 0);
        y = 8 + (i % 2);
        h = 2;
      }
      agPetFillGrid(ctx, p.b, x, y, 1, h);
      if (h > 1) agPetFillGrid(ctx, p.s, x, y + h - 1, 1, 1);
    }
  }

  function agPetDrawEyes(ctx, spec, pet, expr, geo, now) {
    const p = spec.palette;
    const blink = now < pet.blinkUntil && expr.eyes !== 'happy';
    const lookActive = now < pet.gazeUntil;
    const lookX = lookActive ? pet.lookX || 0 : 0;
    const lookY = lookActive ? pet.lookY || 0 : 0;
    const mode = blink ? 'closed' : expr.eyes;
    const eyeY = spec.art.eyes.y + geo.eyeDy;
    const xs = spec.art.eyes.xs;

    for (let i = 0; i < xs.length; i++) {
      const x = xs[i] + geo.eyeDx;
      if (mode === 'happy') {
        agPetFillGrid(ctx, p.o, x - 1, eyeY, 1, 1);
        agPetFillGrid(ctx, p.o, x + 2, eyeY, 1, 1);
        agPetFillGrid(ctx, p.o, x, eyeY + 1, 2, 1);
      } else if (mode === 'wide') {
        agPetFillGrid(ctx, p.o, x, eyeY, 2, 2);
      } else if (mode === 'half' || mode === 'closed') {
        agPetFillGrid(ctx, p.o, x, eyeY + 1, 2, 1);
      } else if (mode === 'angry') {
        agPetFillGrid(ctx, p.o, x, eyeY + 1, 2, 1);
        agPetFillGrid(ctx, p.o, x + (i === 0 ? 1 : 0), eyeY, 1, 1);
      } else if (mode === 'look') {
        const px = x + Math.max(-1, Math.min(1, lookX));
        const py = eyeY + (lookY > 0 ? 1 : 0);
        agPetFillGrid(ctx, p.o, px, py, 1, lookY ? 1 : 2);
      } else {
        const px = x + Math.max(-1, Math.min(1, lookX));
        const py = eyeY + (lookY > 0 ? 1 : 0);
        agPetFillGrid(ctx, p.o, px, py, 1, lookY ? 1 : 2);
      }
    }

    if (expr.blush) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      agPetFillGrid(ctx, p.h || '#ffb3c7', 2, eyeY + 2, 2, 1);
      agPetFillGrid(ctx, p.h || '#ffb3c7', 12, eyeY + 2, 2, 1);
      ctx.restore();
    }
  }

  function agPetDrawMouth(ctx, spec, geo, expr, p) {
    const x = spec.art.mouth.x;
    const y = spec.art.mouth.y + geo.mouthDy;
    if (expr.mouth === 'smile') {
      agPetFillGrid(ctx, p.s, x - 1, y, 1, 1);
      agPetFillGrid(ctx, p.s, x + 2, y, 1, 1);
      agPetFillGrid(ctx, p.s, x, y + 1, 2, 1);
    } else if (expr.mouth === 'open') {
      agPetFillGrid(ctx, p.o, x, y, 2, 1);
      agPetFillGrid(ctx, p.h || p.s, x, y + 1, 2, 1);
    } else {
      agPetFillGrid(ctx, p.s, x, y, 2, 1);
    }
  }

  function agPetDrawPet(pet, now) {
    if (!pet || !pet.ctx) return;
    const ctx = pet.ctx;
    const spec = pet.spec;
    const p = spec.palette;
    const pose = agPetResolvePose(pet, now);
    const expr = AG_PET_EXPR[pose] || AG_PET_EXPR.idle;
    const reduced = agPetReducedMotion();
    const seconds = now / 1000;
    const geo = agPetPoseGeometry(spec, pose, now);

    const grounded = !pet.stackedOn && !pet.dragging && !pet.flying && pet.offsetY >= -2;
    const bob = grounded && pose === 'idle' && !reduced ? Math.round(Math.sin(seconds * 1.8 + spec.phase) * 1.2) : 0;

    ctx.clearRect(0, 0, AG_PET_CANVAS_W, AG_PET_CANVAS_H);
    if (grounded) {
      const lift = Math.max(0, -pet.offsetY);
      agPetDrawShadow(ctx, pet, 0.22 - Math.min(0.14, lift * 0.012));
    }

    const mirror = Boolean(pet.mirror);
    ctx.save();
    if (mirror) {
      ctx.translate(AG_PET_CANVAS_W, 0);
      ctx.scale(-1, 1);
    }
    if (bob) ctx.translate(0, bob);

    if (geo.shadowRow) agPetFillGrid(ctx, p.s, geo.shadowRow.x, geo.shadowRow.y, geo.shadowRow.w, 1);
    agPetDrawCatTail(ctx, spec, geo, p);
    agPetDrawCatEars(ctx, spec, geo, p);
    agPetFillGrid(ctx, p.b, geo.body.x, geo.body.y, geo.body.w, geo.body.h);
    agPetDrawLegs(ctx, spec, geo, pose, now, p);
    agPetDrawClaws(ctx, spec, geo, pose, p);
    agPetDrawEyes(ctx, spec, pet, expr, geo, now);
    agPetDrawMouth(ctx, spec, geo, expr, p);
    ctx.restore();

    agPetDrawSymbol(pet, now);
    agPetDrawParticles(pet, now);
  }

  function agPetDrawGlyph(ctx, def, x, y, alpha, scale) {
    if (!def) return;
    const s = scale || def.scale || 2;
    ctx.save();
    ctx.globalAlpha = agPetClamp(alpha, 0, 1);
    for (let r = 0; r < def.rows.length; r++) {
      const row = def.rows[r];
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        const color = def.palette[ch];
        if (ch === '.' || !color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x + c * s, y + r * s, s, s);
      }
    }
    ctx.restore();
  }

  function agPetDrawSymbol(pet, now) {
    const sym = pet.symbol;
    if (!sym) return;
    if (now >= sym.until) {
      pet.symbol = null;
      return;
    }
    const def = AG_PET_GLYPHS[sym.type];
    if (!def) return;
    const total = Math.max(1, sym.until - sym.at);
    const progress = agPetClamp((now - sym.at) / total, 0, 1);
    const alpha = progress < 0.72 ? 1 : Math.max(0, (1 - progress) / 0.28);
    const scale = def.scale || 2;
    const glyphW = def.rows[0].length * scale;
    const x = sym.x != null ? sym.x : AG_PET_CANVAS_W / 2 - glyphW / 2;
    const y = (sym.y != null ? sym.y : 4) - Math.sin(progress * Math.PI) * 3 - progress * 3;
    agPetDrawGlyph(pet.ctx, def, x, y, alpha, scale);
  }

  function agPetDrawParticles(pet, now) {
    if (!pet.particles || pet.particles.length === 0) return;
    const ctx = pet.ctx;
    for (let i = 0; i < pet.particles.length; i++) {
      const p = pet.particles[i];
      if (now >= p.until) continue;
      const alpha = agPetClamp((p.until - now) / Math.max(1, p.until - p.at), 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
      ctx.restore();
    }
  }

  function agPetDrawAll() {
    const now = Date.now();
    agPetSyncStackPositions();
    for (let i = 0; i < agPetPets.length; i++) {
      agPetApplyDom(agPetPets[i], now);
      agPetDrawPet(agPetPets[i], now);
    }
  }

  /* ───────────────────────────── 粒子与符号 ───────────────────────────── */

  function agPetSetSymbol(pet, type, ms) {
    if (!pet) return;
    const now = Date.now();
    pet.symbol = { type, at: now, until: now + Math.max(120, Number(ms) || 700) };
    agPetKickMotion();
  }

  function agPetAddParticle(pet, opts) {
    if (!pet || !opts) return;
    const now = Date.now();
    pet.particles.push({
      x: Number(opts.x) || 0,
      y: Number(opts.y) || 0,
      vx: Number(opts.vx) || 0,
      vy: Number(opts.vy) || 0,
      gravity: Number(opts.gravity) || 0,
      size: Number(opts.size) || 2,
      color: opts.color || 'rgba(60, 56, 50, 0.35)',
      at: now,
      until: now + (Number(opts.ms) || 520)
    });
    if (pet.particles.length > 24) pet.particles.shift();
  }

  function agPetSpawnDust(pet, count) {
    if (!pet || agPetReducedMotion()) return;
    for (let i = 0; i < count; i++) {
      agPetAddParticle(pet, {
        x: AG_PET_CANVAS_W / 2 + (Math.random() - 0.5) * 28,
        y: AG_PET_CANVAS_H - 7,
        vx: (Math.random() - 0.5) * 1.6,
        vy: -0.4 - Math.random() * 0.9,
        gravity: 0.07,
        size: 2,
        color: 'rgba(70, 64, 58, 0.42)',
        ms: 380 + Math.random() * 260
      });
    }
  }

  function agPetSpawnSpark(pet, count) {
    if (!pet || agPetReducedMotion()) return;
    for (let i = 0; i < count; i++) {
      agPetAddParticle(pet, {
        x: AG_PET_CANVAS_W / 2 + (Math.random() - 0.5) * 34,
        y: 12 + Math.random() * 14,
        vx: (Math.random() - 0.5) * 1.2,
        vy: -0.5 - Math.random() * 0.8,
        gravity: 0.02,
        size: 2,
        color: '#f0b429',
        ms: 520 + Math.random() * 320
      });
    }
  }

  function agPetStepParticles(pet, k, now) {
    if (!pet.particles || pet.particles.length === 0) return;
    const alive = [];
    for (let i = 0; i < pet.particles.length; i++) {
      const p = pet.particles[i];
      if (now >= p.until) continue;
      p.vy += p.gravity * k;
      p.x += p.vx * k;
      p.y += p.vy * k;
      alive.push(p);
    }
    pet.particles = alive;
  }

  /* ───────────────────────────── 物理 / 动画循环 ───────────────────────────── */

  function agPetKickMotion() {
    if (agPetDisposed || agPetMotion) return;
    if (!agPetStageEl) return;
    agPetMotion = true;
    agPetMotionLast = 0;
    agPetMotionFrame = agPetRequestFrame(agPetMotionStep);
  }

  function agPetNeedsFrames(now) {
    for (let i = 0; i < agPetPets.length; i++) {
      const pet = agPetPets[i];
      if (pet.dragging || pet.flying || pet.returning || pet.petting) return true;
      if (pet.modeUntil && pet.modeUntil > now) return true;
      if (pet.symbol && pet.symbol.until > now) return true;
      if (pet.particles && pet.particles.length > 0) return true;
    }
    return false;
  }

  function agPetStepFlight(pet, k, now) {
    const bounds = agPetBounds(pet);
    pet.vy += AG_PET_GRAVITY * k;
    const drag = Math.pow(AG_PET_AIR_DRAG, k);
    pet.vx *= drag;
    pet.vy *= drag;
    pet.offsetX += pet.vx * k;
    pet.offsetY += pet.vy * k;

    if (pet.offsetX < bounds.minX) {
      pet.offsetX = bounds.minX;
      pet.vx = Math.abs(pet.vx) * 0.45;
    } else if (pet.offsetX > bounds.maxX) {
      pet.offsetX = bounds.maxX;
      pet.vx = -Math.abs(pet.vx) * 0.45;
    }
    if (pet.offsetY < bounds.minY) {
      pet.offsetY = bounds.minY;
      pet.vy = Math.abs(pet.vy) * 0.45;
    }

    pet.rot = agPetClamp(-pet.vx * 0.7, -14, 14);
    agPetTryBump(pet, now);

    if (pet.offsetY >= pet.floorY) {
      pet.offsetY = pet.floorY;
      if (Math.abs(pet.vy) > 2.4 && pet.bounces < AG_PET_MAX_BOUNCES) {
        pet.vy = -Math.abs(pet.vy) * AG_PET_BOUNCE;
        pet.vx *= 0.82;
        pet.bounces += 1;
        agPetSpawnDust(pet, 2);
      } else {
        agPetSettle(pet, now);
      }
    }
  }

  function agPetSettle(pet, now) {
    pet.flying = false;
    pet.returning = false;
    pet.vx = 0;
    pet.vy = 0;
    pet.rot = 0;
    pet.bounces = 0;
    pet.airPose = null;
    pet.dragging = false;
    agPetSetDraggingAttr(pet, false);
    pet.squashAt = now;
    pet.squashMs = 240;
    pet.squashAmp = 0.2;
    agPetSpawnDust(pet, 3);
    if (pet.anchored) {
      pet.offsetY = 0;
      pet.mode = 'land';
      pet.modeUntil = now + 220;
    } else {
      pet.mode = 'land';
      pet.modeUntil = now + 300;
      pet.awayUntil = now + AG_PET_AWAY_MS + Math.round(Math.random() * 700);
      // 落地后朝家的方向看，提醒可以回来
      pet.lookX = pet.offsetX > 0 ? -1 : pet.offsetX < 0 ? 1 : 0;
      pet.gazeUntil = now + 1500;
    }
  }

  function agPetStepReturn(pet, k, now) {
    const dx = -pet.offsetX;
    const dy = -pet.offsetY;
    const dist = Math.hypot(dx, dy);
    const step = 5.4 * k;
    if (dist <= step + 0.4) {
      pet.offsetX = 0;
      pet.offsetY = 0;
      pet.returning = false;
      pet.anchored = true;
      pet.mode = 'happy';
      pet.modeUntil = now + 850;
      pet.symbol = { type: 'spark', at: now, until: now + 700 };
      pet.squashAt = now;
      pet.squashMs = 220;
      pet.squashAmp = 0.1;
      agPetSpawnSpark(pet, 2);
    } else {
      pet.offsetX += (dx / dist) * step;
      pet.offsetY += (dy / dist) * step;
      pet.lookX = dx > 1 ? 1 : dx < -1 ? -1 : 0;
      pet.gazeUntil = now + 600;
    }
  }

  function agPetStepMotion() {
    if (agPetDisposed) {
      agPetMotion = false;
      agPetMotionFrame = null;
      return;
    }
    const now = Date.now();
    const visible = agPetStageEl && agPetStageEl.getAttribute('data-visible') === '1' && !document.hidden;
    if (!visible) {
      agPetMotion = false;
      agPetMotionFrame = null;
      agPetMotionLast = 0;
      return;
    }
    const dt = agPetMotionLast ? agPetClamp(now - agPetMotionLast, 6, 48) : 16.7;
    agPetMotionLast = now;
    const k = dt / 16.667;

    agPetSyncStackPositions();
    for (let i = 0; i < agPetPets.length; i++) {
      const pet = agPetPets[i];
      if (!pet.stackedOn) {
        if (pet.flying) agPetStepFlight(pet, k, now);
        else if (pet.returning) agPetStepReturn(pet, k, now);
      }
      agPetStepParticles(pet, k, now);

      if (pet.petting && now - pet.lastHeartAt > 480) {
        pet.lastHeartAt = now;
        pet.symbol = { type: 'heart', at: now, until: now + 900 };
      }
    }

    agPetSyncStackPositions();
    for (let i = 0; i < agPetPets.length; i++) {
      agPetApplyDom(agPetPets[i], now);
      agPetDrawPet(agPetPets[i], now);
    }

    if (agPetNeedsFrames(now)) {
      agPetMotionFrame = agPetRequestFrame(agPetMotionStep);
    } else {
      agPetMotion = false;
      agPetMotionFrame = null;
      agPetMotionLast = 0;
    }
  }

  function agPetMotionStep() {
    agPetMotionFrame = null;
    agPetStepMotion();
  }

  /* ───────────────────────────── 互动 ───────────────────────────── */

  function agPetLaunch(pet, vx, vy, opts = {}) {
    if (!pet || agPetDisposed) return;
    if (pet.dragging) return;
    if (pet.stackedOn) agPetDetach(pet);
    const speed = Math.hypot(Number(vx) || 0, Number(vy) || 0);
    if (speed > 2.2) agPetEjectRider(pet, Date.now());
    pet.flying = true;
    pet.returning = false;
    pet.awayUntil = 0;
    pet.bounces = 0;
    pet.vx = agPetClamp(Number(vx) || 0, -22, 22);
    pet.vy = agPetClamp(Number(vy) || 0, -22, 22);
    pet.floorY = pet.anchored ? 0 : agPetBounds(pet).maxY;
    pet.airPose = opts.airPose || 'dangle';
    if (opts.mode) {
      pet.mode = opts.mode;
      pet.modeUntil = opts.ms ? Date.now() + opts.ms : 0;
    }
    agPetApplyDom(pet, Date.now());
    agPetKickMotion();
  }

  function agPetWorldCenter(pet) {
    const origin = agPetStageOrigin();
    return {
      x: origin.left + pet.index * AG_PET_SLOT_W + pet.offsetX + AG_PET_CANVAS_W / 2,
      y: origin.top + pet.offsetY + AG_PET_CANVAS_H / 2
    };
  }

  function agPetOther(pet) {
    for (let i = 0; i < agPetPets.length; i++) {
      if (agPetPets[i] !== pet) return agPetPets[i];
    }
    return null;
  }

  function agPetTryBump(pet, now) {
    if (!pet || agPetDisposed || pet.stackedOn) return;
    const other = agPetOther(pet);
    if (!other || other.stackedOn || other.dragging || other.flying || other.returning) return;
    if (now - (pet.lastBumpAt || 0) < 800 || now - (other.lastBumpAt || 0) < 800) return;

    const a = agPetWorldCenter(pet);
    const b = agPetWorldCenter(other);
    if (Math.abs(a.x - b.x) > 38 || Math.abs(a.y - b.y) > 12) return;

    pet.lastBumpAt = now;
    other.lastBumpAt = now;
    const speed = Math.hypot(pet.vx, pet.vy);
    const dir = b.x >= a.x ? 1 : -1;

    if (speed > 5.5) {
      other.mode = 'wow';
      other.modeUntil = now + 820;
      other.symbol = { type: 'bang', at: now, until: now + 820 };
      other.lookX = -dir;
      other.gazeUntil = now + 900;
      other.mirror = false;
      agPetLaunch(other, dir * 3.4, -2.4, { airPose: 'dangle' });
      agPetSpawnSpark(other, 1);
    } else {
      other.mode = 'glance';
      other.modeUntil = now + 720;
      other.symbol = { type: 'note', at: now, until: now + 720 };
      other.lookX = -dir;
      other.gazeUntil = now + 900;
      if (other.anchored && !other.flying) {
        agPetLaunch(other, 0, -2.3, { airPose: 'happy' });
      }
    }
    agPetKickMotion();
  }

  function agPetStartMode(pet, mode, ms, opts = {}) {
    if (!pet) return;
    const now = Date.now();
    pet.mode = mode;
    pet.modeUntil = ms > 0 ? now + ms : 0;
    pet.mirror = Boolean(opts.mirror);
    if (opts.symbol) pet.symbol = { type: opts.symbol, at: now, until: now + (opts.symMs || ms) };
    if (opts.squash) {
      pet.squashAt = now;
      pet.squashMs = 220;
      pet.squashAmp = opts.squash;
    }
    agPetKickMotion();
  }

  function agPetPoke(pet, fromPointer) {
    if (!pet || agPetDisposed) return;
    if (pet.dragging) return;
    const now = Date.now();
    if (now - (pet.lastPokeAt || 0) > AG_PET_POKE_WINDOW_MS) pet.pokes = 0;
    pet.pokes += 1;
    pet.lastPokeAt = now;
    pet.petting = false;

    let mode = 'happy';
    let ms = 800;
    let symbol = 'spark';
    let mirror = false;
    let hop = false;
    if (pet.pokes === 1) {
      mode = 'happy';
      ms = 800;
      symbol = 'spark';
      hop = Boolean(fromPointer);
    } else if (pet.pokes === 2) {
      mode = 'jiggle';
      ms = 950;
      symbol = 'note';
    } else if (pet.pokes === 3) {
      mode = 'tilt';
      ms = 1100;
      symbol = 'q';
    } else if (pet.pokes === 4) {
      mode = 'wow';
      ms = 950;
      symbol = 'bang';
      hop = Boolean(fromPointer);
    } else {
      mode = 'sulk';
      ms = 3200;
      symbol = 'vein';
      mirror = true;
      pet.pokes = 0;
    }

    agPetStartMode(pet, mode, ms, { symbol, mirror, squash: 0.16 });
    if (hop && !agPetReducedMotion() && pet.anchored && !pet.flying && !pet.stackedOn) {
      agPetLaunch(pet, 0, -4.2, { airPose: 'happy', mode, ms });
    }
    if (mode === 'happy' || mode === 'wow') agPetSpawnSpark(pet, 2);
    window.__agy_pixel_pets_last = { id: pet.spec.id, at: now, count: pet.pokes, action: mode };
    agPetKickMotion();
  }

  function agPetFeed(pet, kind) {
    if (!pet || agPetDisposed || pet.dragging) return;
    agPetCancelHold(pet);
    pet.pokes = 0;
    pet.lastPokeAt = 0;
    pet.petting = false;
    agPetStartMode(pet, 'feed', 1600, {
      symbol: kind === 'coffee' ? 'coffee' : 'donut',
      symMs: 1600,
      squash: 0.12
    });
    agPetSpawnSpark(pet, 1);
    window.__agy_pixel_pets_last = { id: pet.spec.id, at: Date.now(), count: 0, action: kind === 'coffee' ? 'coffee' : 'donut' };
  }

  /* ───────────────────────────── 指针交互 ───────────────────────────── */

  function agPetCancelHold(pet) {
    if (pet.holdTimer) {
      clearTimeout(pet.holdTimer);
      pet.holdTimer = null;
    }
  }

  function agPetBeginDrag(pet, drag, now) {
    if (!drag || drag.moved) return;
    drag.moved = true;
    agPetCancelHold(pet);
    if (pet.stackedOn) agPetDetach(pet);
    pet.petting = false;
    pet.dragging = true;
    pet.anchored = false;
    pet.flying = false;
    pet.returning = false;
    pet.awayUntil = 0;
    pet.mode = 'dangle';
    pet.modeUntil = 0;
    pet.mirror = false;
    pet.symbol = null;
    pet.particles = [];
    pet.dragRot = 0;
    pet.floorY = agPetBounds(pet).maxY;
    agPetSetDraggingAttr(pet, true);
    agPetClearSnapHints();
    agPetKickMotion();
  }

  function agPetOnPointerDown(pet, ev) {
    if (agPetDisposed || !ev) return;
    if (ev.button !== undefined && ev.button !== 0) return;
    if (ev.altKey) {
      if (typeof ev.preventDefault === 'function') ev.preventDefault();
      if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
      pet.suppressClickUntil = Date.now() + 500;
      agPetFeed(pet, 'coffee');
      return;
    }
    if (typeof ev.preventDefault === 'function') ev.preventDefault();
    if (typeof ev.stopPropagation === 'function') ev.stopPropagation();

    const now = Date.now();
    agPetCancelHold(pet);
    const wasReturning = Boolean(pet.returning);
    // 抓住空中的宠物：立即冻结当前轨迹，避免“点击后被旧抛掷带走”
    if (pet.flying) {
      pet.flying = false;
      pet.bounces = 0;
      pet.vx = 0;
      pet.vy = 0;
      if (pet.anchored) pet.offsetY = 0;
      pet.mode = 'idle';
      pet.modeUntil = 0;
    }
    pet.returning = false;
    pet.awayUntil = 0;
    pet.petting = false;
    pet.symbol = null;
    agPetClearSnapHints();

    const origin = agPetStageOrigin();
    pet.drag = {
      pointerId: ev.pointerId,
      downX: Number(ev.clientX) || 0,
      downY: Number(ev.clientY) || 0,
      lastX: Number(ev.clientX) || 0,
      lastY: Number(ev.clientY) || 0,
      lastT: now,
      baseX: pet.offsetX,
      baseY: pet.offsetY,
      originLeft: origin.left,
      originTop: origin.top,
      wasReturning,
      moved: false
    };
    try {
      if (pet.el && typeof pet.el.setPointerCapture === 'function') pet.el.setPointerCapture(ev.pointerId);
    } catch (e) {}

    pet.holdTimer = setTimeout(() => {
      pet.holdTimer = null;
      if (agPetDisposed || !pet.drag || pet.drag.moved) return;
      pet.petting = true;
      pet.pokes = 0;
      pet.lastPokeAt = 0;
      pet.mode = 'pet';
      pet.modeUntil = Date.now() + 1200;
      pet.lastHeartAt = Date.now();
      pet.symbol = { type: 'heart', at: Date.now(), until: Date.now() + 1200 };
      agPetKickMotion();
    }, AG_PET_PET_HOLD_MS);
  }

  function agPetOnPointerMove(pet, ev) {
    const drag = pet.drag;
    if (!drag || agPetDisposed || !ev) return;
    const now = Date.now();
    const dx = (Number(ev.clientX) || 0) - drag.downX;
    const dy = (Number(ev.clientY) || 0) - drag.downY;

    if (!drag.moved && Math.hypot(dx, dy) > AG_PET_DRAG_THRESHOLD) {
      agPetBeginDrag(pet, drag, now);
    }
    if (!drag.moved) return;

    if (typeof ev.preventDefault === 'function') ev.preventDefault();
    if (typeof ev.stopPropagation === 'function') ev.stopPropagation();

    const dt = Math.max(4, now - drag.lastT);
    const instVx = (((Number(ev.clientX) || 0) - drag.lastX) / dt) * 16.667;
    const instVy = (((Number(ev.clientY) || 0) - drag.lastY) / dt) * 16.667;
    pet.vx = pet.vx * 0.4 + instVx * 0.6;
    pet.vy = pet.vy * 0.4 + instVy * 0.6;
    pet.dragRot = agPetClamp(-pet.vx * 0.7, -14, 14);

    const bounds = agPetBounds(pet);
    pet.offsetX = agPetClamp(drag.baseX + dx, bounds.minX, bounds.maxX);
    pet.offsetY = agPetClamp(drag.baseY + dy, bounds.minY, bounds.maxY);
    pet.floorY = bounds.maxY;
    pet.lookX = pet.vx < -0.6 ? -1 : pet.vx > 0.6 ? 1 : pet.lookX;
    pet.gazeUntil = now + 500;

    drag.lastX = Number(ev.clientX) || 0;
    drag.lastY = Number(ev.clientY) || 0;
    drag.lastT = now;

    agPetTryBump(pet, now);
    agPetUpdateSnapHint(pet);
    agPetSyncStackPositions();
    agPetDrawAll();
    agPetKickMotion();
  }

  function agPetReleaseCapture(pet, ev) {
    try {
      if (pet.el && typeof pet.el.releasePointerCapture === 'function' && ev && ev.pointerId !== undefined) {
        pet.el.releasePointerCapture(ev.pointerId);
      }
    } catch (e) {}
  }

  function agPetDropFromDrag(pet, now, lastMoveT) {
    const bounds = agPetBounds(pet);
    pet.dragging = false;
    agPetSetDraggingAttr(pet, false);
    pet.mode = 'dangle';
    pet.modeUntil = 0;
    pet.anchored = false;
    pet.floorY = bounds.maxY;
    pet.bounces = 0;
    pet.flying = true;
    pet.awayUntil = 0;
    pet.airPose = 'dangle';
    if (now - (Number(lastMoveT) || now) > 60) {
      pet.vx = 0;
      pet.vy = 0;
    }
    pet.vx = agPetClamp(pet.vx * 0.85, -22, 22);
    pet.vy = agPetClamp(pet.vy * 0.85, -22, 22);
    if (Math.hypot(pet.vx, pet.vy) > 2.2) agPetEjectRider(pet, now);
    else agPetSyncStackPositions();
    agPetApplyDom(pet, now);
    agPetKickMotion();
  }

  function agPetResumeAfterTap(pet, wasReturning, now) {
    if (!pet || pet.stackedOn || pet.anchored || pet.dragging || pet.flying) return;
    const bounds = agPetBounds(pet);
    if (wasReturning) {
      pet.returning = true;
      pet.awayUntil = 0;
    } else if (pet.offsetY < bounds.maxY - 2) {
      pet.flying = true;
      pet.floorY = bounds.maxY;
      pet.vx = 0;
      pet.vy = 0;
      pet.bounces = 0;
    } else {
      pet.awayUntil = now + 1200;
    }
    agPetKickMotion();
  }

  function agPetOnPointerUp(pet, ev) {
    const drag = pet.drag;
    if (!drag || agPetDisposed) return;
    agPetCancelHold(pet);
    agPetReleaseCapture(pet, ev);
    pet.drag = null;
    const now = Date.now();
    pet.suppressClickUntil = now + 420;

    if (drag.moved) {
      agPetClearSnapHints();
      const base = agPetSnapTargetFor(pet);
      if (base && agPetStackOn(pet, base, now)) return;
      agPetDropFromDrag(pet, now, drag.lastT);
      window.__agy_pixel_pets_last = {
        id: pet.spec.id,
        at: now,
        count: pet.pokes,
        action: 'drop'
      };
      return;
    }

    if (pet.petting) {
      pet.petting = false;
      pet.mode = 'happy';
      pet.modeUntil = now + 700;
      pet.symbol = { type: 'heart', at: now, until: now + 700 };
      agPetKickMotion();
    } else {
      agPetPoke(pet, true);
    }
    agPetResumeAfterTap(pet, drag.wasReturning, now);
  }

  function agPetCancelDrag(pet) {
    if (!pet || !pet.drag) return;
    const now = Date.now();
    agPetCancelHold(pet);
    agPetClearSnapHints();
    const drag = pet.drag;
    pet.drag = null;
    pet.petting = false;
    if (drag.moved) {
      agPetDropFromDrag(pet, now, drag.lastT);
    } else {
      pet.mode = 'idle';
      pet.modeUntil = 0;
      agPetSetDraggingAttr(pet, false);
      agPetResumeAfterTap(pet, drag.wasReturning, now);
    }
  }

  function agPetBindPointer(pet) {
    const el = pet.el;
    if (!el || typeof el.addEventListener !== 'function') return;
    el.addEventListener('pointerdown', (ev) => agPetOnPointerDown(pet, ev));
    el.addEventListener('pointermove', (ev) => agPetOnPointerMove(pet, ev));
    el.addEventListener('pointerup', (ev) => agPetOnPointerUp(pet, ev));
    el.addEventListener('pointercancel', (ev) => {
      agPetReleaseCapture(pet, ev);
      agPetCancelDrag(pet);
    });
    el.addEventListener('lostpointercapture', () => agPetCancelDrag(pet));
    el.addEventListener('pointerenter', () => {
      pet.hover = true;
    });
    el.addEventListener('pointerleave', () => {
      pet.hover = false;
    });
    el.addEventListener('contextmenu', (ev) => {
      if (typeof ev.preventDefault === 'function') ev.preventDefault();
      if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
      pet.suppressClickUntil = Date.now() + 600;
      agPetCancelHold(pet);
      agPetFeed(pet, 'donut');
    });
    el.addEventListener('click', (ev) => {
      if (typeof ev.preventDefault === 'function') ev.preventDefault();
      if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
      const now = Date.now();
      if (now < (pet.suppressClickUntil || 0)) return;
      if (pet.dragging || pet.flying) return;
      agPetPoke(pet, false);
    });
    el.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      if (typeof ev.preventDefault === 'function') ev.preventDefault();
      if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
      agPetPoke(pet, false);
    });
  }

  /* ───────────────────────────── 布局 / 待机 ───────────────────────────── */

  function agPetResetPet(pet) {
    if (!pet) return;
    agPetCancelHold(pet);
    const stackedId = pet.spec.id;
    pet.drag = null;
    pet.dragging = false;
    pet.flying = false;
    pet.returning = false;
    pet.anchored = true;
    pet.stackedOn = null;
    pet.snapTargetId = null;
    pet.offsetX = 0;
    pet.offsetY = 0;
    pet.vx = 0;
    pet.vy = 0;
    pet.rot = 0;
    pet.dragRot = 0;
    pet.bounces = 0;
    pet.awayUntil = 0;
    pet.mode = 'idle';
    pet.modeUntil = 0;
    pet.petting = false;
    pet.mirror = false;
    pet.symbol = null;
    pet.particles = [];
    pet.floorY = 0;
    pet.airPose = null;
    pet.lookX = 0;
    pet.lookY = 0;
    pet.gazeUntil = 0;
    agPetSetDraggingAttr(pet, false);
    if (pet.el && typeof pet.el.removeAttribute === 'function') pet.el.removeAttribute('data-stack-hint');
    // 底座被重置时，上面的宠物也一并解除叠放
    for (let i = 0; i < agPetPets.length; i++) {
      if (agPetPets[i] !== pet && agPetPets[i].stackedOn === stackedId) agPetPets[i].stackedOn = null;
    }
    agPetApplyDom(pet, Date.now());
  }

  function agPetResetAll() {
    for (let i = 0; i < agPetPets.length; i++) agPetResetPet(agPetPets[i]);
    for (let i = 0; i < agPetPets.length; i++) agPetPets[i].stackedOn = null;
  }

  /* ───────────────────────────── 叠放 ───────────────────────────── */

  function agPetById(id) {
    for (let i = 0; i < agPetPets.length; i++) {
      if (agPetPets[i].spec.id === id) return agPetPets[i];
    }
    return null;
  }

  function agPetRiderOf(base) {
    if (!base) return null;
    for (let i = 0; i < agPetPets.length; i++) {
      const pet = agPetPets[i];
      if (pet !== base && pet.stackedOn === base.spec.id) return pet;
    }
    return null;
  }

  /** 叠放时按舞台槽位差对齐两只宠物的世界坐标 */
  function agPetStackOffsetX(base, rider) {
    return base.offsetX + (base.index - rider.index) * AG_PET_SLOT_W;
  }

  function agPetSyncStackPositions() {
    for (let i = 0; i < agPetPets.length; i++) {
      const base = agPetPets[i];
      if (base.stackedOn) continue;
      const rider = agPetRiderOf(base);
      if (!rider || rider.dragging || rider.flying || rider.returning) continue;
      rider.offsetX = agPetStackOffsetX(base, rider);
      rider.offsetY = base.offsetY - AG_PET_STACK_STEP;
      rider.anchored = base.anchored;
      rider.floorY = base.floorY - AG_PET_STACK_STEP;
      rider.awayUntil = 0;
      rider.vx = 0;
      rider.vy = 0;
      rider.rot = 0;
      rider.dragRot = 0;
    }
  }

  function agPetClearSnapHints() {
    for (let i = 0; i < agPetPets.length; i++) {
      const pet = agPetPets[i];
      pet.snapTargetId = null;
      if (pet.el && typeof pet.el.removeAttribute === 'function') pet.el.removeAttribute('data-stack-hint');
    }
  }

  function agPetSnapTargetFor(pet) {
    if (!pet || pet.stackedOn || agPetRiderOf(pet)) return null;
    for (let i = 0; i < agPetPets.length; i++) {
      const base = agPetPets[i];
      if (!base || base === pet || base.stackedOn) continue;
      if (base.dragging || base.flying || base.returning) continue;
      if (agPetRiderOf(base)) continue;
      const targetX = agPetStackOffsetX(base, pet);
      const targetY = base.offsetY - AG_PET_STACK_STEP;
      if (Math.abs(pet.offsetX - targetX) <= AG_PET_STACK_TOL_X && Math.abs(pet.offsetY - targetY) <= AG_PET_STACK_TOL_Y) {
        return base;
      }
    }
    return null;
  }

  function agPetUpdateSnapHint(pet) {
    agPetClearSnapHints();
    if (!pet || pet.stackedOn) return;
    const target = agPetSnapTargetFor(pet);
    if (!target) return;
    pet.snapTargetId = target.spec.id;
    if (target.el && typeof target.el.setAttribute === 'function') target.el.setAttribute('data-stack-hint', '1');
  }

  function agPetStackOn(pet, base, now) {
    if (!pet || !base || pet === base) return false;
    if (pet.stackedOn || base.stackedOn) return false;
    if (agPetRiderOf(pet) || agPetRiderOf(base)) return false;
    const at = Number(now) || Date.now();
    agPetCancelHold(pet);
    pet.drag = null;
    pet.dragging = false;
    pet.flying = false;
    pet.returning = false;
    pet.anchored = base.anchored;
    pet.vx = 0;
    pet.vy = 0;
    pet.rot = 0;
    pet.dragRot = 0;
    pet.bounces = 0;
    pet.awayUntil = 0;
    pet.airPose = null;
    pet.petting = false;
    pet.stackedOn = base.spec.id;
    pet.mode = 'happy';
    pet.modeUntil = at + 950;
    pet.symbol = { type: 'heart', at, until: at + 1100 };
    pet.squashAt = at;
    pet.squashMs = 240;
    pet.squashAmp = 0.16;
    agPetSetDraggingAttr(pet, false);
    agPetClearSnapHints();
    agPetSyncStackPositions();
    agPetApplyDom(pet, at);
    agPetSpawnSpark(pet, 2);
    base.mode = 'happy';
    base.modeUntil = at + 600;
    if (!base.symbol) base.symbol = { type: 'note', at, until: at + 700 };
    window.__agy_pixel_pets_last = { id: pet.spec.id, at, count: pet.pokes, action: 'stack' };
    agPetKickMotion();
    return true;
  }

  function agPetDetach(pet) {
    if (!pet || !pet.stackedOn) return false;
    pet.stackedOn = null;
    pet.anchored = false;
    pet.awayUntil = 0;
    pet.returning = false;
    pet.floorY = agPetBounds(pet).maxY;
    return true;
  }

  function agPetEjectRider(base, now) {
    const rider = agPetRiderOf(base);
    if (!rider) return null;
    const at = Number(now) || Date.now();
    const worldX = agPetStackOffsetX(base, rider);
    rider.stackedOn = null;
    rider.dragging = false;
    rider.returning = false;
    rider.flying = true;
    rider.anchored = false;
    rider.bounces = 0;
    rider.offsetX = worldX;
    rider.offsetY = base.offsetY - AG_PET_STACK_STEP;
    rider.floorY = agPetBounds(rider).maxY;
    rider.vx = (base.offsetX >= 0 ? 1 : -1) * 2.8;
    rider.vy = -2.6;
    rider.rot = 0;
    rider.airPose = 'dangle';
    rider.mode = 'wow';
    rider.modeUntil = at + 800;
    rider.symbol = { type: 'bang', at, until: at + 800 };
    agPetSpawnSpark(rider, 1);
    agPetKickMotion();
    return rider;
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
    const now = Date.now();
    for (let i = 0; i < AG_PET_SPECS.length; i++) {
      const spec = AG_PET_SPECS[i];
      const name = MODULES.i18n === false ? spec.nameEn : spec.nameZh;
      const petEl = document.createElement('div');
      petEl.className = 'agy-pixel-pet';
      petEl.setAttribute('data-pet', spec.id);
      petEl.setAttribute('role', 'button');
      petEl.setAttribute('tabindex', '0');
      petEl.setAttribute('aria-label', MODULES.i18n === false ? `Play with ${name}` : `和${name}玩`);
      petEl.setAttribute('title', MODULES.i18n === false ? `${name} · Drag, click or long-press` : `${name} · 可拖拽、点击或长按`);

      const canvas = document.createElement('canvas');
      canvas.className = 'agy-pixel-pet-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      petEl.appendChild(canvas);

      const pet = {
        spec,
        index: i,
        el: petEl,
        canvas,
        ctx: typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null,
        dpr: 1,
        nextBlink: now + 1800 + i * 900 + Math.round(Math.random() * 1800),
        blinkUntil: 0,
        nextGlance: now + 7000 + Math.round(Math.random() * 6000),
        pokes: 0,
        lastPokeAt: 0,
        mode: 'idle',
        modeUntil: 0,
        mirror: false,
        lookX: 0,
        lookY: 0,
        gazeUntil: 0,
        hover: false,
        rot: 0,
        dragRot: 0,
        offsetX: 0,
        offsetY: 0,
        vx: 0,
        vy: 0,
        floorY: 0,
        bounces: 0,
        anchored: true,
        flying: false,
        returning: false,
        awayUntil: 0,
        airPose: null,
        dragging: false,
        drag: null,
        holdTimer: null,
        petting: false,
        lastHeartAt: 0,
        suppressClickUntil: 0,
        squashAt: 0,
        squashMs: 220,
        squashAmp: 0.16,
        symbol: null,
        particles: [],
        lastBumpAt: 0,
        stackedOn: null,
        snapTargetId: null
      };
      agPetSetupCanvas(pet);
      agPetBindPointer(pet);
      stage.appendChild(petEl);
      pets.push(pet);
    }

    stage.__agyPetPets = pets;
    document.body.appendChild(stage);
    agPetStageEl = stage;
    agPetPets = pets;
    return stage;
  }

  function agPetSyncLayout(force) {
    if (agPetDisposed || !agPetStageEl) return;
    const composer = agPetSettingsOpen() ? null : agPetFindComposer();
    if (!composer) {
      if (agPetStageEl.getAttribute('data-visible') !== '0') {
        agPetStageEl.setAttribute('data-visible', '0');
        agPetStageEl.setAttribute('aria-hidden', 'true');
      }
      agPetResetAll();
      return;
    }

    const busy = agPetPets.some((pet) => pet.dragging || pet.flying || pet.returning || !pet.anchored);
    if (busy && !force) {
      agPetStageEl.setAttribute('data-visible', '1');
      agPetStageEl.removeAttribute('aria-hidden');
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
      agPetResetAll();
      return;
    }

    const oldLeft = agPetParsePx(agPetStageEl.style.left);
    const oldTop = agPetParsePx(agPetStageEl.style.top);
    const left = `${pos.left}px`;
    const top = `${pos.top}px`;
    if (agPetStageEl.style.left !== left) agPetStageEl.style.left = left;
    if (agPetStageEl.style.top !== top) agPetStageEl.style.top = top;

    if (force && (oldLeft !== pos.left || oldTop !== pos.top)) {
      // 舞台锚点变化时同步修正偏移，保证宠物在屏幕上不跳位
      for (let i = 0; i < agPetPets.length; i++) {
        const pet = agPetPets[i];
        if (pet.offsetX === 0 && pet.offsetY === 0) continue;
        pet.offsetX += oldLeft - pos.left;
        pet.offsetY += oldTop - pos.top;
      }
    }

    const wasVisible = agPetStageEl.getAttribute('data-visible') === '1';
    agPetStageEl.setAttribute('data-visible', '1');
    agPetStageEl.removeAttribute('aria-hidden');
    agPetApplyOcclusion();
    if (!wasVisible) {
      agPetResetAll();
      agPetDrawAll();
    }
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

  function agPetStartReturn(pet) {
    if (!pet || pet.stackedOn || pet.dragging || pet.flying || pet.returning) return;
    agPetSyncLayout(true);
    if (!agPetStageEl || agPetStageEl.getAttribute('data-visible') !== '1') return;
    pet.returning = true;
    pet.petting = false;
    pet.mode = 'walk';
    pet.modeUntil = 0;
    pet.awayUntil = 0;
    pet.symbol = null;
    agPetKickMotion();
  }

  function agPetTick() {
    if (agPetDisposed || !agPetStageEl) return;
    const visible = agPetStageEl.getAttribute('data-visible') === '1';
    if (!visible || document.hidden) return;
    const now = Date.now();

    for (let i = 0; i < agPetPets.length; i++) {
      const pet = agPetPets[i];

      if (pet.modeUntil && now >= pet.modeUntil) {
        pet.mode = 'idle';
        pet.modeUntil = 0;
        pet.mirror = false;
      }
      if (pet.symbol && now >= pet.symbol.until) pet.symbol = null;

      const busy = pet.dragging || pet.flying || pet.returning || pet.petting;
      if (!busy && now >= pet.nextBlink) {
        pet.blinkUntil = now + AG_PET_BLINK_MS;
        pet.nextBlink = now + 2300 + Math.round(Math.random() * 3100);
      }
      if (!busy && now >= pet.nextGlance) {
        pet.nextGlance = now + 7000 + Math.round(Math.random() * 7000);
        if (pet.mode === 'idle' && !pet.hover) {
          pet.lookX = Math.random() < 0.5 ? -1 : 1;
          pet.lookY = 0;
          pet.gazeUntil = now + 900;
        }
      }
      if (now > pet.gazeUntil + 700 && !pet.hover && !pet.dragging) {
        pet.lookX = 0;
        pet.lookY = 0;
        pet.gazeUntil = 0;
      }
      if (!pet.stackedOn && !pet.anchored && !pet.dragging && !pet.flying && !pet.returning && pet.awayUntil && now >= pet.awayUntil) {
        agPetStartReturn(pet);
      }
    }

    if (!agPetMotion) {
      if (agPetNeedsFrames(now)) agPetKickMotion();
      else agPetDrawAll();
    }
  }

  /* ───────────────────────────── 启动 / 销毁 ───────────────────────────── */

  function agPetOnGlobalPointerMove(ev) {
    if (agPetDisposed || !agPetStageEl || !ev) return;
    if (agPetStageEl.getAttribute('data-visible') !== '1') return;
    const now = Date.now();
    if (now - agPetLastGazeAt < 80) return;
    agPetLastGazeAt = now;
    const origin = agPetStageOrigin();
    let changed = false;
    for (let i = 0; i < agPetPets.length; i++) {
      const pet = agPetPets[i];
      if (pet.dragging || pet.flying || pet.petting) continue;
      const cx = origin.left + pet.index * AG_PET_SLOT_W + pet.offsetX + AG_PET_CANVAS_W / 2;
      const cy = origin.top + pet.offsetY + AG_PET_CANVAS_H / 2;
      const dx = (Number(ev.clientX) || 0) - cx;
      const dy = (Number(ev.clientY) || 0) - cy;
      let lookX = 0;
      let lookY = 0;
      if (Math.abs(dx) < 300 && Math.abs(dy) < 240) {
        lookX = dx < -24 ? -1 : dx > 24 ? 1 : 0;
        lookY = dy < -24 ? -1 : dy > 24 ? 1 : 0;
        pet.gazeUntil = now + 800;
      }
      if (pet.lookX !== lookX || pet.lookY !== lookY) {
        pet.lookX = lookX;
        pet.lookY = lookY;
        changed = true;
      }
    }
    if (changed && !agPetMotion) agPetDrawAll();
  }

  function agPetOnWindowBlur() {
    for (let i = 0; i < agPetPets.length; i++) {
      if (agPetPets[i].drag) agPetCancelDrag(agPetPets[i]);
    }
  }

  function agyPixelPetsStart() {
    if (IS_SWARM_PLUGIN_FRAME || !ENABLED || !MODULES.pixelPets) return;
    if (typeof document === 'undefined' || !document.body) return;
    agyPixelPetsDispose();
    agPetDisposed = false;
    agPetEnsureStage();
    agPetSyncLayout(true);
    agPetTick();
    agPetTickTimer = setInterval(agPetTick, AG_PET_TICK_MS);
    agPetLayoutTimer = setInterval(agPetSyncLayout, AG_PET_LAYOUT_MS);
    agPetOcclusionTimer = setInterval(agPetApplyOcclusion, AG_PET_OCCLUSION_MS);
    window.addEventListener('resize', agPetScheduleLayout, { passive: true });
    window.addEventListener('scroll', agPetScheduleLayout, { passive: true, capture: true });
    window.addEventListener('pointermove', agPetOnGlobalPointerMove, { passive: true });
    window.addEventListener('blur', agPetOnWindowBlur);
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
    if (agPetOcclusionTimer) {
      clearInterval(agPetOcclusionTimer);
      agPetOcclusionTimer = null;
    }
    if (agPetLayoutPending) {
      clearTimeout(agPetLayoutPending);
      agPetLayoutPending = null;
    }
    if (agPetTickPending) {
      clearTimeout(agPetTickPending);
      agPetTickPending = null;
    }
    if (agPetMotionFrame) {
      agPetCancelFrame(agPetMotionFrame);
      agPetMotionFrame = null;
    }
    agPetMotion = false;
    agPetMotionLast = 0;
    for (let i = 0; i < agPetPets.length; i++) agPetCancelHold(agPetPets[i]);
    try {
      window.removeEventListener('resize', agPetScheduleLayout);
      window.removeEventListener('scroll', agPetScheduleLayout, true);
      window.removeEventListener('pointermove', agPetOnGlobalPointerMove);
      window.removeEventListener('blur', agPetOnWindowBlur);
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

  function agPetStateSnapshot() {
    return agPetPets.map((pet) => ({
      id: pet.spec.id,
      mode: pet.mode,
      offsetX: Math.round(pet.offsetX * 10) / 10,
      offsetY: Math.round(pet.offsetY * 10) / 10,
      dragging: pet.dragging,
      flying: pet.flying,
      returning: pet.returning,
      anchored: pet.anchored,
      pokes: pet.pokes,
      lookX: pet.lookX,
      lookY: pet.lookY,
      petting: pet.petting,
      stackedOn: pet.stackedOn,
      stackDepth: pet.stackedOn ? 1 : 0
    }));
  }

  window.__agy_pixel_pets_helpers = {
    specs: AG_PET_SPECS,
    frameRows: agPetFrameRows,
    computePosition: agPetComputePosition,
    stageSize: { width: AG_PET_STAGE_W, height: AG_PET_STAGE_H },
    getState: agPetStateSnapshot,
    poke(id) {
      const pet = agPetPets.find((item) => item.spec.id === id) || null;
      if (pet) agPetPoke(pet, false);
      return agPetStateSnapshot();
    },
    feed(id, kind) {
      const pet = agPetPets.find((item) => item.spec.id === id) || null;
      if (pet) agPetFeed(pet, kind === 'coffee' ? 'coffee' : 'donut');
      return agPetStateSnapshot();
    },
    stack(id, baseId) {
      const pet = agPetPets.find((item) => item.spec.id === id) || null;
      const base = agPetPets.find((item) => item.spec.id === baseId) || null;
      if (pet && base) agPetStackOn(pet, base, Date.now());
      return agPetStateSnapshot();
    },
    unstack(id) {
      const pet = agPetPets.find((item) => item.spec.id === id) || null;
      if (pet) {
        agPetDetach(pet);
        if (!pet.anchored && pet.offsetY < agPetBounds(pet).maxY - 2) {
          pet.flying = true;
          pet.floorY = agPetBounds(pet).maxY;
          pet.vx = 0;
          pet.vy = 0;
          pet.bounces = 0;
        }
        agPetSyncStackPositions();
        agPetDrawAll();
        agPetKickMotion();
      }
      return agPetStateSnapshot();
    }
  };
