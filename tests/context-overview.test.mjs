/**
 * 概览上下文面板：纯格式化与最小 DOM 挂载测试。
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

function matchesSelector(el, selector) {
  const parts = String(selector)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.some((part) => {
    if (part.startsWith('.')) return el.classList.contains(part.slice(1));
    if (part.startsWith('#')) return el.id === part.slice(1);
    const attr = part.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
    if (!attr) return false;
    const value = el.getAttribute(attr[1]);
    return attr[2] === undefined ? value !== null : value === attr[2];
  });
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
    appendChild(child) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    remove() {
      if (this.parentElement) {
        const index = this.parentElement.children.indexOf(this);
        if (index >= 0) this.parentElement.children.splice(index, 1);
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
    }
  };
  if (attrs.class) {
    for (const name of String(attrs.class).split(/\s+/).filter(Boolean)) el.classList.add(name);
  }
  return el;
}

function find(root, selector, first = false) {
  const out = [];
  collect(root, selector, out, first);
  return out[0] || null;
}

function collect(root, selector, out, first = false) {
  for (const child of root.children) {
    if (matchesSelector(child, selector)) {
      out.push(child);
      if (first) return;
    }
    collect(child, selector, out, first);
    if (first && out.length > 0) return;
  }
}

function makeDom() {
  const body = createEl('body');
  const panel = createEl('div', { 'data-testid': 'overview-panel' });
  body.appendChild(panel);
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
  return { body, panel, document };
}

function payload(overrides = {}) {
  return {
    cid: CID,
    hasData: true,
    hasUsage: true,
    hasBreakdown: true,
    ctx: 276090,
    limit: 512000,
    pct: 54,
    pctExact: 53.9,
    model: 'Gemini 4 Neon (High)',
    inputTokens: 2617,
    cacheReadTokens: 273473,
    compactions: 6,
    categories: [
      { key: 'chat-messages', label: 'Chat Messages', tokens: 260000, percent: 50.8 },
      { key: 'tools', label: 'Tools', tokens: 10000, percent: 2.0 },
      { key: 'system-prompt', label: 'System Prompt', tokens: 6090, percent: 1.2 },
      { key: 'mcp-tools', label: 'Mcp Tools', tokens: 341, percent: 0.1 }
    ],
    updatedAt: 1000,
    ...overrides
  };
}

function loadOverview(dom, initialPayload) {
  const source = fs.readFileSync(path.join(ROOT_DIR, 'core', 'runtime', '70-context-overview.js'), 'utf8');
  const window = {
    localStorage: {
      value: null,
      getItem() {
        return this.value;
      },
      setItem(_key, value) {
        this.value = value;
      }
    }
  };
  const sandbox = {
    console,
    Date,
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
    window,
    document: dom.document,
    MODULES: { i18n: true, contextOverview: true },
    ctxByCid: { [CID]: initialPayload },
    ctxLatestPayload: initialPayload,
    agCtxGetCids: () => [CID]
  };
  vm.createContext(sandbox);
  vm.runInContext(
    `${source}
globalThis.__api = {
  start: agCtxOvStart,
  update: agCtxOvUpdate,
  dispose: agCtxOvDispose,
  helpers: window.__agy_context_overview_helpers,
  setPayload(payload) {
    ctxByCid[${JSON.stringify(CID)}] = payload;
    ctxLatestPayload = payload;
  }
};`,
    sandbox
  );
  return sandbox.__api;
}

test('overview formatting and labels match the context screenshot', () => {
  const api = loadOverview(makeDom(), payload());
  assert.equal(api.helpers.formatTokens(709500), '709.5k');
  assert.equal(api.helpers.formatTokens(786400), '786.4k');
  assert.equal(api.helpers.formatTokens(512), '512');
  assert.equal(api.helpers.formatPct(90.2), '90.2%');
  assert.equal(api.helpers.formatPct(0), '0.0%');
  assert.equal(api.helpers.label('system-prompt', 'System Prompt'), '系统提示');
  assert.equal(api.helpers.label('mcp-tools', 'Mcp Tools'), 'MCP Tools');
});

test('overview mounts one panel under the native overview and renders no subagent list', (t) => {
  const dom = makeDom();
  const api = loadOverview(dom, payload());
  t.after(() => api.dispose());
  api.start();
  const root = dom.document.getElementById('agy-context-overview');
  assert.ok(root);
  assert.equal(root.parentElement, dom.panel);
  assert.match(root.innerHTML, /上下文窗口/);
  assert.match(root.innerHTML, /消息/);
  assert.match(root.innerHTML, /MCP Tools/);
  assert.match(root.innerHTML, /已压缩 6 次/);
  assert.match(root.innerHTML, /缓存复用上下文/);
  assert.match(root.innerHTML, /本步新增输入/);
  assert.match(root.innerHTML, /剩余空间/);
  assert.doesNotMatch(root.innerHTML, /子智能体上下文/);
});

test('overview hides when usage disappears and dispose removes the node', (t) => {
  const dom = makeDom();
  const api = loadOverview(dom, payload());
  t.after(() => api.dispose());
  api.start();
  assert.ok(dom.document.getElementById('agy-context-overview'));
  api.setPayload(payload({ ctx: 0, hasUsage: false }));
  api.update();
  return new Promise((resolve) => {
    setTimeout(() => {
      assert.equal(dom.document.getElementById('agy-context-overview'), null);
      api.dispose();
      resolve();
    }, 90);
  });
});
