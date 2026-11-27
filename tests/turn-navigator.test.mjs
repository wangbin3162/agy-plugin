/**
 * 对话侧边节点导航：纯函数、挂载、悬停预览与点击跳转。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function createEl(tag, attrs = {}) {
  let text = '';
  const el = {
    tagName: String(tag).toUpperCase(),
    nodeType: 1,
    id: attrs.id || '',
    children: [],
    parentElement: null,
    isConnected: true,
    attributes: { ...attrs },
    style: {},
    listeners: {},
    rect: { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 },
    get className() {
      return this.getAttribute('class') || '';
    },
    set className(value) {
      this.setAttribute('class', value);
    },
    get textContent() {
      return text;
    },
    set textContent(value) {
      text = String(value);
      this.children = [];
    },
    get innerText() {
      return text;
    },
    set innerText(value) {
      text = String(value);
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
    },
    scrollIntoView(options) {
      this.lastScroll = options;
    }
  };
  if (attrs.class) {
    el.className = attrs.class;
  }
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
      if (/^[a-zA-Z][a-zA-Z0-9-]*$/.test(part)) return el.tagName === part.toUpperCase();
      const attr = part.match(/^\[([^=\]^]+)(?:\^?="([^"]*)")?\]$/);
      if (attr) {
        const value = el.getAttribute(attr[1]);
        if (value === null) return false;
        if (part.includes('^=')) return value.startsWith(attr[2] || '');
        return attr[2] === undefined ? true : value === attr[2];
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

function buildFixture() {
  const body = createEl('body');
  const view = createEl('div', { 'data-testid': 'conversation-view' });
  view.rect = { top: 0, bottom: 600, left: 100, right: 900, width: 800, height: 600 };
  body.appendChild(view);

  const users = [];
  const assistants = [];
  const tops = [100, 300, 500];
  for (let i = 0; i < 3; i++) {
    const user = createEl('div', { 'data-testid': 'user-message-content' });
    user.rect = { top: tops[i], bottom: tops[i] + 20, left: 200, right: 600, width: 400, height: 20 };
    user.textContent = `第${i + 1}轮用户问题：这两处改动会影响其他机器吗？`;
    view.appendChild(user);
    users.push(user);

    const assistant = createEl('div', { 'data-markdown-root': '' });
    assistant.rect = { top: tops[i] + 40, bottom: tops[i] + 100, left: 200, right: 700, width: 500, height: 60 };
    assistant.textContent = `第${i + 1}轮回答：不会，这两处改动不改变同事机器上的执行结果。`;
    const li = createEl('li');
    li.textContent = `crm-common/pom.xml 只是删掉了重复的配置 ${i + 1}`;
    assistant.appendChild(li);
    view.appendChild(assistant);
    assistants.push(assistant);
  }

  const document = {
    body,
    createElement: (tag) => createEl(tag),
    getElementById: (id) => collect(body, `#${id}`, true)[0] || null,
    querySelectorAll: (selector) => collect(body, selector, false)
  };
  return { body, view, users, assistants, document };
}

function loadNavigator(dom) {
  const source = fs.readFileSync(path.join(ROOT_DIR, 'core', 'runtime', '80-turn-navigator.js'), 'utf8');
  const window = {
    innerWidth: 1200,
    innerHeight: 800,
    listeners: {},
    addEventListener(type, fn) {
      (this.listeners[type] = this.listeners[type] || []).push(fn);
    },
    removeEventListener(type, fn) {
      const list = this.listeners[type] || [];
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    }
  };
  const sandbox = {
    console,
    window,
    document: dom.document,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame: (fn) => {
      fn();
      return 1;
    },
    cancelAnimationFrame: () => {}
  };
  vm.createContext(sandbox);
  vm.runInContext(
    `${source}
globalThis.__api = {
  start: agNavStart,
  dispose: agNavDispose,
  ensureAll: agNavEnsureAll,
  helpers: window.__agy_turn_nav_helpers
};`,
    sandbox
  );
  return { api: sandbox.__api, window };
}

const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

test('navigator helpers truncate and size bars', () => {
  const dom = buildFixture();
  const { api } = loadNavigator(dom);
  const h = api.helpers;
  assert.equal(h.normalizeText('  a\n b  '), 'a b');
  assert.equal(h.truncate('abcdef', 4), 'abc…');
  assert.ok(h.barWidth('short') >= 14);
  assert.ok(h.barWidth('x'.repeat(200)) <= 30);
  const preview = h.buildPreview({ userText: '问题', assistantText: '回答', bulletText: '要点' });
  assert.equal(preview.title, '问题');
  assert.equal(preview.body, '回答');
  assert.equal(preview.bullet, '要点');
});

test('navigator mounts one bar per user turn and hides native rail', (t) => {
  const dom = buildFixture();
  const { api } = loadNavigator(dom);
  t.after(() => api.dispose());
  api.start();
  const rail = dom.body.querySelector('.agy-turn-nav');
  assert.ok(rail);
  assert.equal(rail.querySelectorAll('.agy-turn-nav-item').length, 3);
  assert.equal(dom.body.getAttribute('data-agy-turn-nav'), '1');
  const items = rail.querySelectorAll('.agy-turn-nav-item');
  assert.equal(items[0].getAttribute('data-active'), '1');
});

test('clicking a bar scrolls to its turn', (t) => {
  const dom = buildFixture();
  const { api } = loadNavigator(dom);
  t.after(() => api.dispose());
  api.start();
  const rail = dom.body.querySelector('.agy-turn-nav');
  const items = rail.querySelectorAll('.agy-turn-nav-item');
  items[2].listeners.click[0]({ preventDefault() {}, stopPropagation() {} });
  assert.equal(dom.users[2].lastScroll.behavior, 'smooth');
  assert.equal(dom.users[2].lastScroll.block, 'center');
  assert.equal(items[2].getAttribute('data-active'), '1');
});

test('hovering a bar shows title, answer excerpt and bullet', async (t) => {
  const dom = buildFixture();
  const { api } = loadNavigator(dom);
  t.after(() => api.dispose());
  api.start();
  const rail = dom.body.querySelector('.agy-turn-nav');
  const items = rail.querySelectorAll('.agy-turn-nav-item');
  items[1].listeners.mouseenter[0]();
  await tick(90);
  const card = dom.body.querySelector('#agy-turn-nav-card');
  assert.ok(card);
  assert.equal(card.getAttribute('data-visible'), '1');
  const title = card.querySelector('.agy-turn-nav-card-title');
  const body = card.querySelector('.agy-turn-nav-card-body');
  const bullet = card.querySelector('.agy-turn-nav-card-bullet');
  assert.match(title.textContent, /第2轮用户问题/);
  assert.match(body.textContent, /第2轮回答/);
  assert.match(bullet.textContent, /crm-common\/pom\.xml/);
});

test('dispose removes rails, card and native-hide flag', (t) => {
  const dom = buildFixture();
  const { api } = loadNavigator(dom);
  api.start();
  assert.ok(dom.body.querySelector('.agy-turn-nav'));
  api.dispose();
  assert.equal(dom.body.querySelector('.agy-turn-nav'), null);
  assert.equal(dom.body.querySelector('#agy-turn-nav-card'), null);
  assert.equal(dom.body.getAttribute('data-agy-turn-nav'), null);
});
