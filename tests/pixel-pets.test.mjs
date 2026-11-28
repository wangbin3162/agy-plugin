/**
 * 像素宠物：栅格数据、定位计算、挂载与点击互动。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INPUT_ID = 'antigravity.agentSidePanelInputBox';

function classList() {
  const set = new Set();
  return {
    _set: set,
    add(name) {
      set.add(name);
    },
    contains(name) {
      return set.has(name);
    },
    remove(name) {
      set.delete(name);
    }
  };
}

function createEl(tag, attrs = {}) {
  const el = {
    tagName: String(tag).toUpperCase(),
    nodeType: 1,
    id: attrs.id || '',
    children: [],
    parentElement: null,
    isConnected: true,
    classList: classList(),
    attributes: { ...attrs },
    style: {},
    listeners: {},
    width: 0,
    height: 0,
    rect: { top: 500, right: 900, bottom: 600, left: 300, width: 600, height: 100 },
    get className() {
      return [...this.classList._set].join(' ');
    },
    set className(value) {
      this.classList._set.clear();
      for (const name of String(value || '').split(/\s+/).filter(Boolean)) this.classList.add(name);
    },
    appendChild(child) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    remove() {
      if (this.parentElement) {
        const idx = this.parentElement.children.indexOf(this);
        if (idx >= 0) this.parentElement.children.splice(idx, 1);
      }
      this.parentElement = null;
      this.isConnected = false;
    },
    setAttribute(name, value) {
      this.attributes[name] = String(value);
      if (name === 'id') this.id = String(value);
    },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
    },
    removeAttribute(name) {
      delete this.attributes[name];
    },
    addEventListener(type, fn) {
      (this.listeners[type] = this.listeners[type] || []).push(fn);
    },
    removeEventListener(type, fn) {
      const list = this.listeners[type] || [];
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(ev) {
      const list = this.listeners[ev.type] || [];
      for (const fn of list) fn(ev);
    },
    contains(node) {
      if (node === this) return true;
      return this.children.some((child) => (child.contains ? child.contains(node) : child === node));
    },
    closest(selector) {
      let cur = this;
      while (cur) {
        if (matches(cur, selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    querySelector(selector) {
      return collect(this, selector, true)[0] || null;
    },
    querySelectorAll(selector) {
      return collect(this, selector, false);
    },
    getBoundingClientRect() {
      return this.rect;
    }
  };
  if (attrs.class) el.className = attrs.class;
  return el;
}

function matches(el, selector) {
  return String(selector)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .some((part) => {
      if (part.startsWith('#')) return el.id === part.slice(1);
      if (part.startsWith('.')) return String(el.getAttribute('class') || '').split(/\s+/).includes(part.slice(1));
      if (part.startsWith('[id=')) {
        const m = part.match(/^\[id="([^"]+)"\]$/);
        return Boolean(m && el.id === m[1]);
      }
      const attr = part.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
      if (attr) {
        const value = el.getAttribute(attr[1]);
        return attr[2] === undefined ? value !== null : value === attr[2];
      }
      return false;
    });
}

function collect(root, selector, first, out = []) {
  for (const child of root.children) {
    if (matches(child, selector)) {
      out.push(child);
      if (first) return out;
    }
    collect(child, selector, first, out);
    if (first && out.length > 0) return out;
  }
  return out;
}

function createDom() {
  const body = createEl('body');
  const composer = createEl('div', { id: INPUT_ID });
  composer.rect = { top: 500, right: 900, bottom: 600, left: 300, width: 600, height: 100 };
  body.appendChild(composer);
  const document = {
    body,
    documentElement: createEl('html'),
    hidden: false,
    activeElement: composer,
    createElement: (tag) => createEl(tag),
    getElementById: (id) => collect(body, `#${id}`, true)[0] || null,
    querySelector: (selector) => collect(body, selector, true)[0] || null,
    querySelectorAll: (selector) => collect(body, selector, false),
    addEventListener() {},
    removeEventListener() {}
  };
  return { body, composer, document };
}

function loadPets(dom) {
  const source = fs.readFileSync(path.join(ROOT_DIR, 'core', 'runtime', '85-pixel-pets.js'), 'utf8');
  const window = {
    innerWidth: 1400,
    innerHeight: 900,
    devicePixelRatio: 2,
    listeners: {},
    addEventListener(type, fn) {
      (this.listeners[type] = this.listeners[type] || []).push(fn);
    },
    removeEventListener(type, fn) {
      const list = this.listeners[type] || [];
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    getComputedStyle: () => ({ display: 'block', visibility: 'visible' })
  };
  const sandbox = {
    console,
    Date,
    Math,
    Number,
    String,
    Object,
    Array,
    JSON,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    window,
    document: dom.document,
    SELECTORS: { inputBoxId: INPUT_ID },
    MODULES: { i18n: true, pixelPets: true },
    ENABLED: true,
    IS_SWARM_PLUGIN_FRAME: false
  };
  vm.createContext(sandbox);
  vm.runInContext(
    `${source}
globalThis.__api = {
  start: agyPixelPetsStart,
  dispose: agyPixelPetsDispose,
  helpers: window.__agy_pixel_pets_helpers
};`,
    sandbox
  );
  return { api: sandbox.__api, window };
}

test('pixel pet sprites are two 16-column frames with valid palette cells', () => {
  const { api } = loadPets(createDom());
  assert.equal(api.helpers.specs.length, 2);
  for (const spec of api.helpers.specs) {
    assert.equal(spec.rows.length, 10);
    for (const row of spec.rows) assert.equal(row.length, 16);
    for (const row of spec.rows) {
      for (const ch of row) {
        if (ch === '.') continue;
        assert.ok(spec.palette[ch], `${spec.id} 含无效像素 ${ch}`);
      }
    }
    assert.ok(spec.art && spec.art.body && spec.art.eyes && spec.art.legs);
  }
});

test('blink and happy frames close both eyes without changing grid size', () => {
  const { api } = loadPets(createDom());
  for (const spec of api.helpers.specs) {
    const open = api.helpers.frameRows(spec.id, {});
    const closed = api.helpers.frameRows(spec.id, { blink: true });
    assert.ok(open.join('').includes('o'));
    assert.equal(closed.join('').includes('o'), false);
    assert.deepEqual(
      closed.map((row) => row.length),
      open.map((row) => row.length)
    );
  }
});

test('stage position anchors above the composer and stays inside the viewport', () => {
  const { api } = loadPets(createDom());
  const pos = api.helpers.computePosition(
    { top: 500, right: 900, bottom: 600, left: 300, width: 600, height: 100 },
    { width: 1400, height: 900 },
    api.helpers.stageSize
  );
  assert.equal(pos.visible, true);
  assert.equal(pos.left, 740);
  assert.equal(pos.top, 440);
  const clamped = api.helpers.computePosition(
    { top: 4, right: 100, left: 0, width: 100 },
    { width: 200, height: 100 },
    api.helpers.stageSize
  );
  assert.equal(clamped.visible, true);
  assert.equal(clamped.left, 8);
  assert.equal(clamped.top, 8);
  const missing = api.helpers.computePosition(null, { width: 1400, height: 900 }, api.helpers.stageSize);
  assert.equal(missing.visible, false);
  assert.equal(missing.left, 0);
  assert.equal(missing.top, 0);
});

test('start mounts two pets above the composer and click updates pet state', (t) => {
  const dom = createDom();
  const { api, window } = loadPets(dom);
  t.after(() => api.dispose());
  api.start();
  const stage = dom.document.getElementById('agy-pixel-pets');
  assert.ok(stage);
  assert.equal(stage.getAttribute('data-visible'), '1');
  assert.equal(stage.children.length, 2);
  assert.equal(stage.children[0].getAttribute('data-pet'), 'clawd');
  assert.equal(stage.children[1].getAttribute('data-pet'), 'cat');
  assert.equal(stage.style.left, '740px');
  assert.equal(stage.style.top, '440px');

  stage.children[1].dispatchEvent({ type: 'click' });
  assert.equal(window.__agy_pixel_pets_last.id, 'cat');
  assert.equal(window.__agy_pixel_pets_last.count, 1);
  api.dispose();
  assert.equal(dom.document.getElementById('agy-pixel-pets'), null);
});

test('pointer drag moves the pet, tilts it and drops it into ballistic fall', (t) => {
  const dom = createDom();
  const { api } = loadPets(dom);
  t.after(() => api.dispose());
  api.start();
  const petEl = dom.document.getElementById('agy-pixel-pets').children[0];

  petEl.dispatchEvent({
    type: 'pointerdown',
    button: 0,
    pointerId: 1,
    clientX: 100,
    clientY: 100,
    preventDefault() {},
    stopPropagation() {}
  });
  petEl.dispatchEvent({
    type: 'pointermove',
    pointerId: 1,
    clientX: 160,
    clientY: 126,
    preventDefault() {},
    stopPropagation() {}
  });

  let state = api.helpers.getState()[0];
  assert.equal(state.dragging, true);
  assert.equal(state.flying, false);
  assert.equal(state.offsetX, 60);
  assert.equal(state.offsetY, 26);
  assert.equal(petEl.getAttribute('data-dragging'), '1');
  assert.match(petEl.style.transform, /translate3d\(60px, 26px, 0\)/);

  petEl.dispatchEvent({
    type: 'pointerup',
    pointerId: 1,
    clientX: 160,
    clientY: 126,
    preventDefault() {},
    stopPropagation() {}
  });
  state = api.helpers.getState()[0];
  assert.equal(state.dragging, false);
  assert.equal(state.flying, true);
  assert.equal(state.anchored, false);
  assert.equal(petEl.getAttribute('data-dragging'), null);
});

test('five pokes escalate animation modes and feeding clears the sulk counter', (t) => {
  const dom = createDom();
  const { api, window } = loadPets(dom);
  t.after(() => api.dispose());
  api.start();

  const expected = ['happy', 'jiggle', 'tilt', 'wow', 'sulk'];
  for (let i = 0; i < expected.length; i++) {
    const state = api.helpers.poke('cat').find((pet) => pet.id === 'cat');
    assert.equal(state.mode, expected[i]);
    if (i < expected.length - 1) assert.equal(state.pokes, i + 1);
    assert.equal(window.__agy_pixel_pets_last.action, expected[i]);
  }
  const afterSulk = api.helpers.getState().find((pet) => pet.id === 'cat');
  assert.equal(afterSulk.pokes, 0);

  const afterDonut = api.helpers.feed('cat', 'donut').find((pet) => pet.id === 'cat');
  assert.equal(afterDonut.mode, 'feed');
  assert.equal(afterDonut.pokes, 0);
  assert.equal(window.__agy_pixel_pets_last.action, 'donut');
});

test('long press pets the animal without counting a poke', async (t) => {
  const dom = createDom();
  const { api } = loadPets(dom);
  t.after(() => api.dispose());
  api.start();
  const petEl = dom.document.getElementById('agy-pixel-pets').children[1];

  petEl.dispatchEvent({
    type: 'pointerdown',
    button: 0,
    pointerId: 1,
    clientX: 300,
    clientY: 400,
    preventDefault() {},
    stopPropagation() {}
  });
  await new Promise((resolve) => setTimeout(resolve, 420));

  let state = api.helpers.getState().find((pet) => pet.id === 'cat');
  assert.equal(state.petting, true);
  assert.equal(state.mode, 'pet');

  petEl.dispatchEvent({
    type: 'pointerup',
    pointerId: 1,
    clientX: 300,
    clientY: 400,
    preventDefault() {},
    stopPropagation() {}
  });
  state = api.helpers.getState().find((pet) => pet.id === 'cat');
  assert.equal(state.petting, false);
  assert.equal(state.pokes, 0);
  assert.equal(state.mode, 'happy');
});

test('dragging a pet onto its partner snaps into a two-level tower', (t) => {
  const dom = createDom();
  const { api, window } = loadPets(dom);
  t.after(() => api.dispose());
  api.start();
  const stage = dom.document.getElementById('agy-pixel-pets');
  const clawdEl = stage.children[0];

  clawdEl.dispatchEvent({
    type: 'pointerdown',
    button: 0,
    pointerId: 2,
    clientX: 100,
    clientY: 100,
    preventDefault() {},
    stopPropagation() {}
  });
  clawdEl.dispatchEvent({
    type: 'pointermove',
    pointerId: 2,
    clientX: 176,
    clientY: 74,
    preventDefault() {},
    stopPropagation() {}
  });

  assert.equal(stage.children[1].getAttribute('data-stack-hint'), '1');
  let clawd = api.helpers.getState().find((pet) => pet.id === 'clawd');
  assert.equal(clawd.stackDepth, 0);
  assert.equal(clawd.offsetX, 76);
  assert.equal(clawd.offsetY, -26);

  clawdEl.dispatchEvent({
    type: 'pointerup',
    pointerId: 2,
    clientX: 176,
    clientY: 74,
    preventDefault() {},
    stopPropagation() {}
  });

  clawd = api.helpers.getState().find((pet) => pet.id === 'clawd');
  assert.equal(clawd.stackedOn, 'cat');
  assert.equal(clawd.stackDepth, 1);
  assert.equal(clawd.flying, false);
  assert.equal(window.__agy_pixel_pets_last.action, 'stack');
  assert.equal(stage.children[1].getAttribute('data-stack-hint'), null);

  // 拖动底座时整座塔一起移动
  const catEl = stage.children[1];
  catEl.dispatchEvent({
    type: 'pointerdown',
    button: 0,
    pointerId: 3,
    clientX: 500,
    clientY: 500,
    preventDefault() {},
    stopPropagation() {}
  });
  catEl.dispatchEvent({
    type: 'pointermove',
    pointerId: 3,
    clientX: 520,
    clientY: 500,
    preventDefault() {},
    stopPropagation() {}
  });
  const cat = api.helpers.getState().find((pet) => pet.id === 'cat');
  clawd = api.helpers.getState().find((pet) => pet.id === 'clawd');
  assert.equal(cat.offsetX, 20);
  assert.equal(clawd.stackedOn, 'cat');
  assert.equal(clawd.offsetX, 96);
  assert.equal(clawd.offsetY, -26);
});

test('unstack helper releases the top pet without losing its position', (t) => {
  const dom = createDom();
  const { api } = loadPets(dom);
  t.after(() => api.dispose());
  api.start();

  let state = api.helpers.stack('cat', 'clawd');
  let cat = state.find((pet) => pet.id === 'cat');
  assert.equal(cat.stackedOn, 'clawd');
  assert.equal(cat.offsetX, -76);
  assert.equal(cat.offsetY, -26);

  state = api.helpers.unstack('cat');
  cat = state.find((pet) => pet.id === 'cat');
  assert.equal(cat.stackedOn, null);
  assert.equal(cat.offsetX, -76);
  assert.equal(cat.offsetY, -26);
});
