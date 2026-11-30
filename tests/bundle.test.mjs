/**
 * 注入包：运行时顺序、词典、CSS 与上下文模块开关。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBundleController, normalizeOverrideDict } from '../core/daemon/paths.mjs';
import { RUNTIME_FILES, STYLE_FILES, BUNDLED_FEATURES } from '../core/installer/features.mjs';

test('bundle controller assembles i18n dict, context CSS and runtime', () => {
  const ctrl = createBundleController({});
  assert.equal(ctrl.rebuildBundleIfNeeded(true), true);
  const { activeConfig, cachedInjectScript, cachedPatchVersion } = ctrl.getState();

  assert.equal(activeConfig.modules.i18n, true);
  assert.equal(activeConfig.modules.contextUsage, true);
  assert.equal(activeConfig.modules.effortSlider, true);
  assert.equal(activeConfig.fallbackContextLimit, 512000);
  assert.ok(cachedPatchVersion.startsWith('0.1.0-'));
  assert.ok(cachedInjectScript.length > 300000);
  assert.equal(cachedInjectScript.includes('__AG_BOOT_PAYLOAD__'), false);
  assert.match(cachedInjectScript, /ag-context-ring/);
  assert.match(cachedInjectScript, /agy-ctxov/);
  assert.match(cachedInjectScript, /__ag_context_apply/);
  assert.match(cachedInjectScript, /agy-speed-badge/);
  assert.match(cachedInjectScript, /__agy_apply_user_fonts/);
  assert.match(cachedInjectScript, /__agy_turn_nav_helpers/);
  assert.match(cachedInjectScript, /AntigravityCodexEffortSlider/);
  assert.match(cachedInjectScript, /installCodexEffortSlider/);
  assert.match(cachedInjectScript, /ces-ag-effort-row/);
  assert.match(cachedInjectScript, /__agyEffortSliderDisableAutoBoot/);
  assert.match(cachedInjectScript, /__agy_pixel_pets_helpers/);
  assert.match(cachedInjectScript, /const __agyLib/);
  assert.match(cachedInjectScript, /在访达中显示/);
  assert.match(cachedInjectScript, /agyTaskCardStart/);
  assert.equal(activeConfig.modules.fileMenu, true);
  assert.equal(activeConfig.modules.taskProgress, true);
  assert.match(cachedInjectScript, /版本与更新/);
  assert.match(cachedInjectScript, /scanAndTranslate/);
  assert.ok(cachedInjectScript.includes('.ag-context-ring'));
});

test('runtime order keeps head, i18n, ring and tail deterministic', () => {
  assert.deepEqual([...RUNTIME_FILES], [
    '00-head.js',
    '60-i18n-engine.js',
    '65-context-ring.js',
    '70-context-overview.js',
    '71-effort-slider-vendor.js',
    '72-effort-slider.js',
    '75-settings-ui.js',
    '80-turn-navigator.js',
    '85-pixel-pets.js',
    '87-file-menu.js',
    '88-task-card.js',
    '90-tail.js'
  ]);
  assert.deepEqual([...STYLE_FILES], [
    '00-context-ring.css',
    '10-settings-ui.css',
    '20-context-overview.css',
    '20-turn-nav.css',
    '30-effort-slider.css',
    '40-pixel-pets.css',
    '60-file-menu.css',
    '70-task-card.css'
  ]);
  assert.deepEqual([...BUNDLED_FEATURES], ['i18n', 'contextUsage', 'effortSlider', 'pixelPets']);
});

test('context module is disabled when node:sqlite is unavailable', () => {
  const ctrl = createBundleController({ hasSqlite: false });
  ctrl.rebuildBundleIfNeeded(true);
  const { activeConfig } = ctrl.getState();
  assert.equal(activeConfig.modules.i18n, true);
  assert.equal(activeConfig.modules.contextUsage, false);
});

test('override dictionary ignores comments and non-string values', () => {
  const normalized = normalizeOverrideDict({
    _comment: 'ignored',
    exact: { Settings: '设置', Empty: '', Number: 3 }
  });
  assert.deepEqual(normalized, { Settings: '设置', Empty: '' });
});

