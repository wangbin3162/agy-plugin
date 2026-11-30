/**
 * 设置页写入前的配置清洗。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeConfigPatch } from '../core/daemon/paths.mjs';

const base = {
  enabled: true,
  channel: 'auto',
  modules: { i18n: true, contextUsage: true, effortSlider: true, cdpAutoRelaunch: true },
  contextLimit: 0,
  fallbackContextLimit: 512000,
  selectors: { inputBoxId: 'x' }
};

test('module toggles accept only known boolean keys', () => {
  const next = sanitizeConfigPatch(base, {
    modules: {
      i18n: false,
      contextUsage: true,
      effortSlider: false,
      pixelPets: false,
      cdpAutoRelaunch: false,
      theme: true,
      bogus: 'yes'
    }
  });
  assert.deepEqual(next.modules, {
    i18n: false,
    contextUsage: true,
    effortSlider: false,
    pixelPets: false,
    cdpAutoRelaunch: false
  });
});

test('file menu and task card toggles accept booleans', () => {
  const next = sanitizeConfigPatch(base, {
    modules: { fileMenu: false, taskProgress: true, sidebarPolish: true, modelList: true }
  });
  assert.equal(next.modules.fileMenu, false);
  assert.equal(next.modules.taskProgress, true);
  assert.equal(next.modules.sidebarPolish, undefined);
  assert.equal(next.modules.modelList, undefined);
});

test('channel accepts only auto, stable and insiders', () => {
  assert.equal(sanitizeConfigPatch(base, { channel: 'insiders' }).channel, 'insiders');
  assert.equal(sanitizeConfigPatch(base, { channel: 'nightly' }).channel, 'auto');
});

test('context limits accept 0 or integers within 1000..10000000', () => {
  assert.equal(sanitizeConfigPatch(base, { contextLimit: 1000000 }).contextLimit, 1000000);
  assert.equal(sanitizeConfigPatch(base, { contextLimit: 0 }).contextLimit, 0);
  assert.equal(sanitizeConfigPatch(base, { contextLimit: 999 }).contextLimit, 0);
  assert.equal(sanitizeConfigPatch(base, { contextLimit: -1 }).contextLimit, 0);
  assert.equal(sanitizeConfigPatch(base, { contextLimit: 1.5 }).contextLimit, 0);
  assert.equal(sanitizeConfigPatch(base, { fallbackContextLimit: 256000 }).fallbackContextLimit, 256000);
  assert.equal(sanitizeConfigPatch(base, { fallbackContextLimit: 999 }).fallbackContextLimit, 512000);
});

test('unknown patch keys are ignored and the input object is not mutated', () => {
  const next = sanitizeConfigPatch(base, { contextLimit: 256000, extra: 'keep' });
  assert.equal(next.contextLimit, 256000);
  assert.equal(next.extra, undefined);
  assert.equal(base.contextLimit, 0);
  assert.deepEqual(next.selectors, { inputBoxId: 'x' });
});

test('invalid patches leave the current config intact', () => {
  assert.deepEqual(sanitizeConfigPatch(base, null), base);
  assert.deepEqual(sanitizeConfigPatch(base, { modules: { i18n: 'off' } }), base);
});

test('font config is normalized and unsafe CSS is stripped', () => {
  const next = sanitizeConfigPatch(base, {
    fonts: { mode: 'split', global: ' PingFang SC ', ui: 'Inter', chat: '', code: 'iTerm2; url(evil)' }
  });
  assert.deepEqual(next.fonts, {
    mode: 'split',
    global: 'PingFang SC',
    ui: 'Inter',
    chat: '',
    code: ''
  });
});

test('updateRepo accepts owner/repo and can be cleared', () => {
  assert.equal(sanitizeConfigPatch(base, { updateRepo: 'owner/repo' }).updateRepo, 'owner/repo');
  assert.equal(sanitizeConfigPatch({ ...base, updateRepo: 'owner/repo' }, { updateRepo: '' }).updateRepo, '');
  assert.equal(sanitizeConfigPatch({ ...base, updateRepo: 'owner/repo' }, { updateRepo: 'bad' }).updateRepo, 'owner/repo');
});
