/**
 * Part 72: 思考强度滑块接入。
 * 完整滑块来自 MIT 上游 antigravity-Codex-Claude-effort-slider，vendored 在 71 段。
 */
  let agyEffortInstance = null;

  function agyEffortRemoveVendorDom() {
    for (const selector of [
      '.ces-ag-section',
      '.ces-inline',
      '.ces-root',
      '.ces-set',
      '.ces-update-toast'
    ]) {
      try {
        document.querySelectorAll(selector).forEach((el) => el.remove());
      } catch (e) {}
    }
    try {
      document.getElementById('ag-codex-effort-slider-styles')?.remove();
    } catch (e) {}
    for (const attr of [
      'data-ces-slider-ready',
      'data-ces-model-selected',
      'data-ces-orch-row',
      'data-ces-orch-b',
      'data-ces-orch-tunable'
    ]) {
      try {
        document.querySelectorAll(`[${attr}]`).forEach((el) => el.removeAttribute(attr));
      } catch (e) {}
    }
  }

  function agyEffortStart() {
    if (IS_SWARM_PLUGIN_FRAME || !ENABLED || !MODULES.effortSlider) return;
    if (typeof document === 'undefined' || !document.body) return;
    const vendor = window.AntigravityCodexEffortSlider;
    if (!vendor || typeof vendor.installCodexEffortSlider !== 'function') {
      console.warn('[agy-plugin] 思考强度滑块模块不可用');
      return;
    }
    try {
      if (agyEffortInstance && typeof agyEffortInstance.stop === 'function') agyEffortInstance.stop();
    } catch (e) {}
    agyEffortInstance = vendor.installCodexEffortSlider({
      document,
      window,
      rememberEffort: true
    });
    window.__agy_effort_vendor_version = vendor.PLUGIN_VERSION || '';
  }

  function agyEffortDispose() {
    if (agyEffortInstance && typeof agyEffortInstance.stop === 'function') {
      try {
        agyEffortInstance.stop();
      } catch (e) {}
    }
    agyEffortInstance = null;
    const current = window.__agCodexEffortSliderInstance;
    if (current && typeof current.stop === 'function') {
      try {
        current.stop();
      } catch (e) {}
    }
    try {
      delete window.__agCodexEffortSliderInstance;
    } catch (e) {}
    agyEffortRemoveVendorDom();
  }
