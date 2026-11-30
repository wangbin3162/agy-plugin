/**
 * 设置页：原生 Settings 挂载、中文/英文渲染、开关与通道写入。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function classList() {
  const set = new Set();
  return {
    add(name) {
      set.add(name);
    },
    contains(name) {
      return set.has(name);
    },
    remove(name) {
      set.delete(name);
    },
    get all() {
      return [...set];
    }
  };
}

function matches(el, selector) {
  if (!selector) return false;
  if (selector === '[role="dialog"]') return el.getAttribute('role') === 'dialog';
  if (selector.startsWith('#')) return el.id === selector.slice(1);
  if (selector.startsWith('.')) {
    const classes = selector.split('.').filter(Boolean);
    return classes.every((name) => el.classList.contains(name));
  }
  const attr = selector.match(/^\[([^=\]^]+)(?:\^?="([^"]*)")?\]$/);
  if (attr) {
    const value = el.getAttribute(attr[1]);
    if (value === null) return false;
    if (selector.includes('^=')) return value.startsWith(attr[2] || '');
    return attr[2] === undefined ? true : value === attr[2];
  }
  return false;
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
    innerHTML: '',
    scrollTop: 0,
    get firstElementChild() {
      return this.children[0] || null;
    },
    get className() {
      return this.classList.all.join(' ');
    },
    set className(value) {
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
    }
  };
  for (const name of String(attrs.class || '').split(/\s+/).filter(Boolean)) el.classList.add(name);
  return el;
}

function collect(root, selector, first, out = []) {
  const parts = String(selector)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const child of root.children) {
    if (parts.some((part) => matches(child, part))) {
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
  const dialog = createEl('div', { class: 'settings-modal-container', role: 'dialog' });
  const splitRow = createEl('div', { class: 'relative flex w-full h-full' });
  const sidebar = createEl('div', { 'data-testid': 'settings-sidebar' });
  const listRoot = createEl('div');
  const navGroup = createEl('div');
  const nativeBtn = createEl('button', { 'data-testid': 'settings-nav-item-General' });
  navGroup.appendChild(nativeBtn);
  listRoot.appendChild(navGroup);
  sidebar.appendChild(listRoot);
  const rightPane = createEl('div');
  splitRow.appendChild(sidebar);
  splitRow.appendChild(rightPane);
  dialog.appendChild(splitRow);
  body.appendChild(dialog);

  const document = {
    body,
    createElement: (tag) => createEl(tag),
    getElementById: (id) => collect(body, `#${id}`, true)[0] || null,
    querySelector: (selector) => collect(body, selector, true)[0] || null,
    querySelectorAll: (selector) => collect(body, selector, false)
  };
  return { body, dialog, splitRow, sidebar, navGroup, rightPane, document };
}

function loadSettings(dom) {
  const source = fs.readFileSync(path.join(ROOT_DIR, 'core', 'runtime', '75-settings-ui.js'), 'utf8');
  let config = {
    enabled: true,
    channel: 'auto',
    modules: { i18n: true, contextUsage: true, cdpAutoRelaunch: true },
    contextLimit: 0,
    fallbackContextLimit: 512000,
    fonts: { mode: 'global', global: '', ui: '', chat: '', code: '' },
    updateRepo: ''
  };
  const updates = [];
  const updateChecks = [];
  const updateApplies = [];
  let reloadCount = 0;
  const window = {
    confirm: () => true,
    __agyGetSettingsState(payload) {
      const req = JSON.parse(payload);
      window.__agy_on_settings_state(req.reqId, {
        ok: true,
        version: '0.1.0-test',
        config,
        meta: { configPath: '/tmp/agy/user/config.json', hasSqlite: true, installDir: '/tmp/agy' },
        installedFonts: { sans: ['PingFang SC', 'Inter'], mono: ['SF Mono', 'JetBrains Mono'] }
      });
    },
    __agyUpdateSettings(payload) {
      const req = JSON.parse(payload);
      updates.push(req.patch);
      if (req.patch.modules) config = { ...config, modules: { ...config.modules, ...req.patch.modules } };
      if (req.patch.channel) config = { ...config, channel: req.patch.channel };
      if (req.patch.contextLimit !== undefined) config = { ...config, contextLimit: req.patch.contextLimit };
      if (req.patch.fallbackContextLimit !== undefined) {
        config = { ...config, fallbackContextLimit: req.patch.fallbackContextLimit };
      }
      if (req.patch.fonts) config = { ...config, fonts: { ...config.fonts, ...req.patch.fonts } };
      if (req.patch.updateRepo !== undefined) config = { ...config, updateRepo: req.patch.updateRepo };
      window.__agy_on_settings_state(req.reqId, {
        ok: true,
        version: '0.1.0-test',
        config,
        meta: { configPath: '/tmp/agy/user/config.json', hasSqlite: true, installDir: '/tmp/agy' },
        installedFonts: { sans: ['PingFang SC', 'Inter'], mono: ['SF Mono', 'JetBrains Mono'] }
      });
    },
    __agyCheckUpdate(payload) {
      const req = JSON.parse(payload);
      updateChecks.push(req);
      window.__agy_on_settings_state(req.reqId, {
        ok: true,
        status: 'update_available',
        currentVersion: '0.1.0',
        latestVersion: '0.2.0',
        updateAvailable: true,
        canSyncMain: false,
        changedCount: 2,
        targetRef: 'main',
        releaseUrl: 'https://example.com/release',
        error: ''
      });
    },
    __agyApplyUpdate(payload) {
      const req = JSON.parse(payload);
      updateApplies.push(req);
      window.__agy_on_settings_state(req.reqId, {
        ok: true,
        applied: true,
        version: '0.2.0',
        filesUpdated: 2,
        restarting: true,
        error: ''
      });
    },
    __agyReload(payload) {
      const req = JSON.parse(payload);
      reloadCount += 1;
      window.__agy_on_settings_state(req.reqId, { ok: true, reloaded: true, version: '0.1.0-test' });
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
    JSON,
    Promise,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    window,
    document: dom.document,
    IS_SWARM_PLUGIN_FRAME: false,
    ENABLED: true,
    PATCH_VERSION: '0.1.0-auto-test',
    MODULES: { i18n: true, contextUsage: true, cdpAutoRelaunch: true },
    boot: {
      userConfig: config,
      userConfigPath: '/tmp/agy/user/config.json',
      capabilities: { sqlite: true }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(
    `${source}
globalThis.__api = {
  start: agySettingsStart,
  dispose: agySettingsDispose,
  strings: AGY_SETTINGS_STRINGS
};`,
    sandbox
  );
  return { api: sandbox.__api, window, updates, updateChecks, updateApplies, getReloadCount: () => reloadCount };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

test('settings page mounts a native sidebar entry and pane', (t) => {
  const dom = createDom();
  const { api } = loadSettings(dom);
  t.after(() => api.dispose());
  api.start();
  const nav = dom.document.getElementById('agy-settings-nav-btn');
  const pane = dom.document.getElementById('agy-settings-pane');
  assert.ok(nav);
  assert.ok(pane);
  assert.equal(nav.getAttribute('data-testid'), 'settings-nav-item-AgyPlugin');
  assert.equal(dom.rightPane.children.includes(pane), true);
});

test('opening the tab renders Chinese settings and fetches daemon state', async (t) => {
  const dom = createDom();
  const { api } = loadSettings(dom);
  t.after(() => api.dispose());
  api.start();
  const nav = dom.document.getElementById('agy-settings-nav-btn');
  nav.listeners.click[0]({ preventDefault() {}, stopPropagation() {} });
  await tick();
  assert.equal(dom.dialog.getAttribute('data-agy-plugin-settings-open'), '1');
  const pane = dom.document.getElementById('agy-settings-pane');
  assert.match(pane.innerHTML, /中文界面/);
  assert.match(pane.innerHTML, /上下文用量圆环/);
  assert.match(pane.innerHTML, /像素宠物/);
  assert.match(pane.innerHTML, /文件右键菜单/);
  assert.doesNotMatch(pane.innerHTML, /任务进度卡/);
  assert.doesNotMatch(pane.innerHTML, /侧栏样式/);
  assert.doesNotMatch(pane.innerHTML, /模型列表图标/);
  assert.match(pane.innerHTML, /字体/);
  assert.match(pane.innerHTML, /PingFang SC/);
  assert.match(pane.innerHTML, /版本与更新/);
  assert.match(pane.innerHTML, /未配置更新源/);
  assert.match(pane.innerHTML, /v0\.1\.0/);
  api.dispose();
});

test('toggling i18n writes a module patch and re-renders in English', async (t) => {
  const dom = createDom();
  const { api, updates } = loadSettings(dom);
  t.after(() => api.dispose());
  api.start();
  dom.document.getElementById('agy-settings-nav-btn').listeners.click[0]({
    preventDefault() {},
    stopPropagation() {}
  });
  await tick();
  const pane = dom.document.getElementById('agy-settings-pane');
  const switchEl = { checked: false, getAttribute: (key) => (key === 'data-mod' ? 'i18n' : null) };
  pane.listeners.change[0]({ target: { closest: (sel) => (sel === 'input[data-mod]' ? switchEl : null) } });
  await tick();
  assert.deepEqual(updates.at(-1), { modules: { i18n: false } });
  assert.match(pane.innerHTML, /Chinese interface/);
  api.dispose();
});

test('channel segmented control writes the selected channel', async (t) => {
  const dom = createDom();
  const { api, updates } = loadSettings(dom);
  t.after(() => api.dispose());
  api.start();
  dom.document.getElementById('agy-settings-nav-btn').listeners.click[0]({
    preventDefault() {},
    stopPropagation() {}
  });
  await tick();
  const pane = dom.document.getElementById('agy-settings-pane');
  const segEl = {
    getAttribute: (key) => (key === 'data-field' ? 'channel' : key === 'data-value' ? 'insiders' : null)
  };
  pane.listeners.click[0]({
    preventDefault() {},
    target: { closest: (sel) => (sel === '.agy-s-seg-btn[data-field]' ? segEl : null) }
  });
  await tick();
  assert.deepEqual(updates.at(-1), { channel: 'insiders' });
  api.dispose();
});

test('font select writes a sanitized font patch', async (t) => {
  const dom = createDom();
  const { api, updates } = loadSettings(dom);
  t.after(() => api.dispose());
  api.start();
  dom.document.getElementById('agy-settings-nav-btn').listeners.click[0]({
    preventDefault() {},
    stopPropagation() {}
  });
  await tick();
  const pane = dom.document.getElementById('agy-settings-pane');
  const selectEl = {
    value: 'PingFang SC',
    getAttribute: (key) => (key === 'data-font-slot' ? 'global' : null)
  };
  pane.listeners.change[0]({
    target: { closest: (sel) => (sel === 'select[data-font-slot]' ? selectEl : null) }
  });
  await tick();
  assert.deepEqual(updates.at(-1), { fonts: { global: 'PingFang SC' } });
  api.dispose();
});

test('update source, check, apply and reload flow', async (t) => {
  const dom = createDom();
  const { api, updates, updateChecks, updateApplies, getReloadCount } = loadSettings(dom);
  t.after(() => api.dispose());
  api.start();
  dom.document.getElementById('agy-settings-nav-btn').listeners.click[0]({
    preventDefault() {},
    stopPropagation() {}
  });
  await tick();
  const pane = dom.document.getElementById('agy-settings-pane');

  const repoInput = { value: 'owner/repo', closest: (sel) => (sel === 'input[data-update-repo]' ? repoInput : null) };
  pane.listeners.change[0]({ target: repoInput });
  await tick();
  assert.deepEqual(updates.at(-1), { updateRepo: 'owner/repo' });

  const checkBtn = { closest: (sel) => (sel === '[data-action="check-update"]' ? checkBtn : null) };
  pane.listeners.click[0]({ preventDefault() {}, target: checkBtn });
  await tick();
  assert.equal(updateChecks.at(-1).repo, 'owner/repo');
  assert.match(pane.innerHTML, /发现新版本 v0\.2\.0/);
  assert.doesNotMatch(pane.innerHTML, /data-action="apply-update" disabled/);

  const applyBtn = { closest: (sel) => (sel === '[data-action="apply-update"]' ? applyBtn : null) };
  pane.listeners.click[0]({ preventDefault() {}, target: applyBtn });
  await tick();
  assert.equal(updateApplies.at(-1).repo, 'owner/repo');
  assert.match(pane.innerHTML, /已应用，等待后台重启/);

  const reloadBtn = { closest: (sel) => (sel === '[data-action="reload-plugin"]' ? reloadBtn : null) };
  pane.listeners.click[0]({ preventDefault() {}, target: reloadBtn });
  await tick();
  assert.equal(getReloadCount(), 1);
  api.dispose();
});

test('dispose removes the nav entry and pane', (t) => {
  const dom = createDom();
  const { api } = loadSettings(dom);
  t.after(() => api.dispose());
  api.start();
  assert.ok(dom.body.querySelector('#agy-settings-pane'));
  api.dispose();
  assert.equal(dom.body.querySelector('#agy-settings-pane'), null);
  assert.equal(dom.body.querySelector('#agy-settings-nav-wrap'), null);
});
