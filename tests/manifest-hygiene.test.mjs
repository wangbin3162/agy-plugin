/**
 * manifest 完整性、词典覆盖与仓库卫生。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyCoreIntegrity } from '../core/installer/manifest.mjs';
import { RUNTIME_FILES, STYLE_FILES } from '../core/installer/features.mjs';
import { normalizeUserConfig } from '../install.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('core manifest matches every file under core/', () => {
  const res = verifyCoreIntegrity(ROOT_DIR);
  assert.equal(res.ok, true, `manifest 漂移: ${JSON.stringify(res.modified)}`);
});

test('i18n dictionary is valid and keeps model labels untranslated', () => {
  const dict = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'core', 'i18n.json'), 'utf8'));
  const keys = Object.keys(dict);
  assert.ok(keys.length >= 800, `词条过少: ${keys.length}`);
  assert.equal(dict.Settings, '系统设置');
  assert.equal(dict['New Conversation'], '新建对话');
  for (const keepEn of ['Minimal', 'Low', 'Medium', 'High', 'Extra', 'Extra High', 'XHigh', 'Max', 'Orchestrator']) {
    assert.equal(Object.prototype.hasOwnProperty.call(dict, keepEn), false, `模型/强度标签不应翻译: ${keepEn}`);
  }
});

test('runtime and style directories contain exactly the declared files', () => {
  const runtimeDir = path.join(ROOT_DIR, 'core', 'runtime');
  const runtimeFiles = fs
    .readdirSync(runtimeDir)
    .filter((name) => name.endsWith('.js'))
    .sort();
  assert.deepEqual(runtimeFiles, [...RUNTIME_FILES].sort());

  const styleDir = path.join(ROOT_DIR, 'core', 'styles');
  const styleFiles = fs
    .readdirSync(styleDir)
    .filter((name) => name.endsWith('.css'))
    .sort();
  assert.deepEqual(styleFiles, [...STYLE_FILES].sort());
});

test('default user config enables both migrated features', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'user', 'config.json'), 'utf8'));
  assert.equal(cfg.modules.i18n, true);
  assert.equal(cfg.modules.contextUsage, true);
  assert.equal(cfg.modules.navigator, true);
  assert.equal(cfg.modules.effortSlider, true);
  assert.equal(cfg.modules.pixelPets, true);
  assert.equal(cfg.modules.fileMenu, true);
  assert.equal(cfg.modules.taskProgress, true);
  assert.equal(cfg.contextLimit, 0);
});

test('install normalization keeps every module toggle', () => {
  const cfg = normalizeUserConfig({
    modules: { i18n: false, contextUsage: true, navigator: false, effortSlider: false, pixelPets: false, theme: true }
  });
  assert.deepEqual(cfg.modules, {
    i18n: false,
    contextUsage: true,
    navigator: false,
    effortSlider: false,
    pixelPets: false,
    fileMenu: true,
    taskProgress: true,
    cdpAutoRelaunch: true
  });
});

test('no stale feature references from the reference project leak into runtime', () => {
  const runtimeDir = path.join(ROOT_DIR, 'core', 'runtime');
  for (const name of RUNTIME_FILES) {
    const src = fs.readFileSync(path.join(runtimeDir, name), 'utf8');
    assert.equal(/ag-live-metrics-pill|ag-turn-metrics|ag-quota|ag-prompt-ghost/.test(src), false, `${name} 仍有旧功能节点`);
  }
});
