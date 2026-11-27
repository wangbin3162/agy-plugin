/**
 * 圆环纯函数与最小 DOM 挂载测试。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CID = '2f5a4161-b1c6-4d45-9bac-de752dbd4f1b';
const INPUT_ID = 'antigravity.agentSidePanelInputBox';
const HOME_GREETING = '[data-testid="home-greeting"], [data-testid="home-splash-content"]';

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
    children: [],
    parentElement: null,
    isConnected: true,
    classList: classList(),
    attributes: { ...attrs },
    style: {},
    listeners: {},
    _html: '',
    get className() {
      return [...this.classList._set].join(' ');
    },
    set className(value) {
      this.classList._set.clear();
      for (const name of String(value || '').split(/\s+/).filter(Boolean)) this.classList.add(name);
    },
    get innerHTML() {
      return this._html;
    },
    set innerHTML(value) {
      this._html = String(value);
    },
    get nextElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx >= 0 ? this.parentElement.children[idx + 1] || null : null;
    },
    appendChild(child) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    insertBefore(child, ref) {
      child.parentElement = this;
      const idx = this.children.indexOf(ref);
      if (idx < 0) this.children.push(child);
      else this.children.splice(idx, 0, child);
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
    dispatchEvent(ev) {
      for (const fn of this.listeners[ev.type] || []) fn(ev);
    },
    matches(selector) {
      if (selector === ':hover') return false;
      if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
      return false;
    },
    closest(selector) {
      let cur = this;
      while (cur) {
        if (matchesSelector(cur, selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    contains(node) {
      if (node === this) return true;
      return this.children.some((child) => (child.contains ? child.contains(node) : child === node));
    },
    querySelector(selector) {
      return find(this, selector, true);
    },
    querySelectorAll(selector) {
      const out = [];
      collect(this, selector, out);
      return out;
    },
    getBoundingClientRect() {
      return { left: 100, top: 100, width: 18, height: 18 };
    }
  };
  if (attrs.class) {
    for (const name of String(attrs.class).split(/\s+/).filter(Boolean)) el.classList.add(name);
  }
  return el;
}

function matchesSelector(el, selector) {
  if (!selector) return false;
  if (selector.startsWith('.')) return el.classList.contains(selector.slice(1));
  const attrMatch = selector.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
  if (attrMatch) {
    const value = el.getAttribute(attrMatch[1]);
    return attrMatch[2] === undefined ? value !== null : value === attrMatch[2];
  }
  if (selector.startsWith('#') && el.id === selector.slice(1)) return true;
  return false;
}

function find(root, selector, first) {
  const out = [];
  collect(root, selector, out, first);
  return out[0] || null;
}

function collect(root, selector, out, first = false) {
  const parts = String(selector)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const child of root.children) {
    if (parts.some((part) => matchesSelector(child, part))) {
      out.push(child);
      if (first) return;
    }
    collect(child, selector, out, first);
    if (first && out.length > 0) return;
  }
}

function createDom() {
  const body = createEl('body');
  const holder = createEl('div', { 'data-cascade-id': CID });
  const inputBox = createEl('div', { id: INPUT_ID });
  const row = createEl('div', { class: 'agy-composer-footer' });
  const leftGroup = createEl('div');
  const rightGroup = createEl('div');
  const trigger = createEl('button', { 'data-testid': 'model-selector-trigger' });
  leftGroup.appendChild(trigger);
  row.appendChild(leftGroup);
  row.appendChild(rightGroup);
  inputBox.appendChild(row);
  holder.appendChild(inputBox);
  body.appendChild(holder);

  const document = {
    body,
    createElement: (tag) => createEl(tag),
    getElementById: (id) => find(body, `#${id}`, true),
    querySelector: (selector) => find(body, selector, true),
    querySelectorAll: (selector) => {
      const out = [];
      collect(body, selector, out);
      return out;
    }
  };
  return { body, holder, inputBox, row, leftGroup, rightGroup, trigger, document };
}

function loadRing(dom, withDetails = false) {
  const source = fs.readFileSync(path.join(ROOT_DIR, 'core', 'runtime', '65-context-ring.js'), 'utf8');
  const detailsSource = withDetails
    ? fs.readFileSync(path.join(ROOT_DIR, 'core', 'runtime', '70-context-overview.js'), 'utf8')
    : '';
  const sandbox = {
    console,
    Math,
    Number,
    String,
    Object,
    Array,
    Boolean,
    JSON,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    SELECTORS: { inputBoxId: INPUT_ID, homeGreeting: HOME_GREETING },
    MODULES: { contextUsage: true },
    window: { innerWidth: 1200 },
    document: dom.document
  };
  vm.createContext(sandbox);
  vm.runInContext(
    `${source}
${detailsSource}
globalThis.__api = {
  helpers: window.__ag_context_ring_helpers,
  details: window.__agy_context_details_helpers,
  apply: window.__ag_context_apply,
  ensureAll: agCtxEnsureAll,
  dispose: agCtxDispose
};`,
    sandbox
  );
  return sandbox.__api;
}

function payload(overrides = {}) {
  return {
    cid: CID,
    hasData: true,
    ctx: 276090,
    limit: 512000,
    pct: 54,
    level: 'ok',
    model: 'Gemini 4 Neon (High)',
    updatedAt: 1000,
    ...overrides
  };
}

test('ring helpers clamp, format and describe usage', () => {
  const api = loadRing(createDom());
  const h = api.helpers;
  assert.equal(h.clampPct(-5), 0);
  assert.equal(h.clampPct(105), 100);
  assert.equal(h.clampPct(53.7), 54);
  assert.equal(h.level(54), 'ok');
  assert.equal(h.level(79), 'ok');
  assert.equal(h.level(80), 'warn');
  assert.equal(h.level(94), 'warn');
  assert.equal(h.level(95), 'crit');
  assert.equal(h.formatTokens(276090), '276.1k');
  assert.equal(h.formatTokens(512000), '512k');
  assert.equal(h.formatTokens(1500000), '1.5M');
  assert.equal(h.formatTokens(999), '999');
  assert.equal(h.describe(payload()).aria, '上下文用量 54%，已用 276.1k / 上限 512k');
  assert.equal(h.describe(payload()).detailText, '已用 276.1k / 上限 512k');
  assert.equal(h.describe(payload()).ringLabel, '54%');
  assert.equal(h.describe(payload({ hasData: false })), null);
  assert.equal(h.describeSpeed(payload()), null);
  const speed = h.describeSpeed(payload({ tps: 42.4, e2eTps: 35.2, ttft: 1.2, outTok: 512 }));
  assert.equal(speed.label, '42 tok/s');
  assert.equal(speed.level, 'normal');
  assert.equal(h.describeSpeed(payload({ tps: 72, outTok: 512 })).level, 'fast');
  assert.equal(h.describeSpeed(payload({ tps: 18, outTok: 512 })).level, 'slow');
  assert.match(speed.detailText, /端到端 35 tok\/s/);
  assert.match(speed.detailText, /首字 1\.2s/);
  assert.match(speed.detailText, /输出 512 tok/);
});

test('ring svg tracks percentage and level', () => {
  const api = loadRing(createDom());
  const svg = api.helpers.buildRingSvg(54, 'ok');
  assert.match(svg, /ag-ctx-ring-arc ag-ctx-level-ok/);
  assert.match(svg, /stroke-dashoffset="18\.79"/);
  assert.match(api.helpers.buildRingSvg(100, 'crit'), /stroke-dashoffset="0\.00"/);
});

test('apply mounts one ring before the right toolbar group', () => {
  const dom = createDom();
  const api = loadRing(dom);
  const applied = api.apply([payload()]);
  assert.equal(applied, 1);
  const ring = dom.inputBox.querySelector('.ag-context-ring');
  assert.ok(ring);
  assert.equal(ring.getAttribute('aria-label'), '上下文用量 54%，已用 276.1k / 上限 512k');
  assert.equal(ring.getAttribute('data-level'), 'ok');
  assert.match(ring.innerHTML, /ag-context-pct/);
  assert.match(ring.innerHTML, />54%</);
  assert.deepEqual(dom.row.children, [dom.leftGroup, ring, dom.rightGroup]);

  api.apply([payload({ pct: 96, level: 'crit', updatedAt: 2000 })]);
  assert.equal(ring.getAttribute('data-level'), 'crit');
  assert.equal(ring.getAttribute('aria-label'), '上下文用量 96%，已用 276.1k / 上限 512k');
  assert.match(ring.innerHTML, /ag-ctx-level-crit/);
});

test('speed badge mounts next to the ring and hides without rate data', () => {
  const dom = createDom();
  const api = loadRing(dom);
  api.apply([payload({ tps: 42.4, e2eTps: 35.2, ttft: 1.2, outTok: 512, updatedAt: 1100 })]);
  const ring = dom.inputBox.querySelector('.ag-context-ring');
  const speed = dom.inputBox.querySelector('.agy-speed-badge');
  assert.ok(ring);
  assert.ok(speed);
  assert.equal(speed.textContent, '42 tok/s');
  assert.equal(speed.getAttribute('aria-label'), '生成速率 42 tok/s');
  assert.equal(speed.getAttribute('data-level'), 'normal');
  assert.deepEqual(dom.row.children, [dom.leftGroup, ring, speed, dom.rightGroup]);

  api.apply([payload({ hasData: false, tps: 0, outTok: 0, updatedAt: 1200 })]);
  assert.equal(dom.inputBox.querySelector('.agy-speed-badge'), null);
  assert.equal(dom.inputBox.querySelector('.ag-context-ring'), null);
});

test('ring hover opens the rich context detail card', async (t) => {
  const dom = createDom();
  const api = loadRing(dom, true);
  t.after(() => api.dispose());
  api.apply([
    payload({
      compactions: 3,
      inputTokens: 2617,
      cacheReadTokens: 273473,
      categories: [
        { key: 'chat-messages', label: 'Chat Messages', tokens: 260000 },
        { key: 'tools', label: 'Tools', tokens: 10000 },
        { key: 'mcp-tools', label: 'Mcp Tools', tokens: 341 }
      ]
    })
  ]);
  const ring = dom.inputBox.querySelector('.ag-context-ring');
  assert.ok(ring);
  ring.dispatchEvent({ type: 'mouseenter' });
  await new Promise((resolve) => setTimeout(resolve, 90));
  const tooltip = dom.body.querySelector('#ag-context-ring-tooltip');
  assert.ok(tooltip);
  assert.equal(tooltip.getAttribute('data-visible'), '1');
  assert.match(tooltip.className, /ag-ctx-detail-card/);
  assert.match(tooltip.innerHTML, /上下文窗口/);
  assert.match(tooltip.innerHTML, /消息/);
  assert.match(tooltip.innerHTML, /MCP Tools/);
  assert.match(tooltip.innerHTML, /已压缩 3 次/);
  assert.match(tooltip.innerHTML, /缓存复用上下文/);
  assert.match(tooltip.innerHTML, /本步新增输入/);
  assert.match(tooltip.innerHTML, /剩余空间/);
  assert.doesNotMatch(tooltip.innerHTML, /子智能体上下文/);
});

test('apply removes the ring when data becomes unavailable', () => {
  const dom = createDom();
  const api = loadRing(dom);
  api.apply([payload()]);
  assert.ok(dom.inputBox.querySelector('.ag-context-ring'));
  api.apply([payload({ hasData: false, updatedAt: 3000 })]);
  assert.equal(dom.inputBox.querySelector('.ag-context-ring'), null);
  assert.equal(api.dispose(), undefined);
  assert.equal(dom.body.querySelector('#ag-context-ring-tooltip'), null);
});
