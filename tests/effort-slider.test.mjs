/**
 * 完整思考强度滑块：vendored 上游 API 与宿主启停接入。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('vendored slider keeps the full upstream feature set', () => {
  const src = fs.readFileSync(path.join(ROOT_DIR, 'core', 'runtime', '71-effort-slider-vendor.js'), 'utf8');
  assert.ok(src.length > 300000, 'vendored slider should be the full upstream client');
  assert.match(src, /window\.__agyEffortSliderDisableAutoBoot = true/);
  assert.match(src, /root\.AntigravityCodexEffortSlider = exportsObj/);
  assert.match(src, /function installCodexEffortSlider/);
  assert.match(src, /function installAntigravityObserver/);
  assert.match(src, /function paintDither/);
  assert.match(src, /SETTINGS_SCHEMA/);
  assert.match(src, /orchestratorPlannerIndex/);
  assert.match(src, /ces-claude-canvas/);
});

function loadIntegration({ effortSlider = true, vendor = null } = {}) {
  const source = fs.readFileSync(path.join(ROOT_DIR, 'core', 'runtime', '72-effort-slider.js'), 'utf8');
  const calls = [];
  const instance = {
    stop() {
      calls.push('stop');
    }
  };
  const document = {
    body: {},
    querySelectorAll: () => [],
    getElementById: () => null
  };
  const window = {
    AntigravityCodexEffortSlider:
      vendor === null
        ? {
            PLUGIN_VERSION: '1.5.1',
            installCodexEffortSlider(options) {
              calls.push(options);
              return instance;
            }
          }
        : vendor
  };
  const sandbox = {
    console,
    document,
    window,
    ENABLED: true,
    IS_SWARM_PLUGIN_FRAME: false,
    MODULES: { effortSlider }
  };
  vm.createContext(sandbox);
  vm.runInContext(
    `${source}
globalThis.__api = { start: agyEffortStart, dispose: agyEffortDispose };`,
    sandbox
  );
  return { api: sandbox.__api, calls, window, document };
}

test('integration starts and stops the vendored slider with host options', () => {
  const { api, calls, window, document } = loadIntegration();
  api.start();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].document, document);
  assert.equal(calls[0].window, window);
  assert.equal(calls[0].rememberEffort, true);
  assert.equal(window.__agy_effort_vendor_version, '1.5.1');
  api.dispose();
  assert.deepEqual(calls, [calls[0], 'stop']);
  assert.equal(window.__agy_effort_vendor_version, '1.5.1');
});

test('integration does not start when the module is disabled', () => {
  const { api, calls } = loadIntegration({ effortSlider: false });
  api.start();
  assert.equal(calls.length, 0);
});

test('integration fails soft when the vendor API is missing', () => {
  const { api, calls } = loadIntegration({ vendor: {} });
  api.start();
  assert.equal(calls.length, 0);
});
