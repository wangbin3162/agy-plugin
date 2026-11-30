/**
 * Part 90: DOMContentLoaded 收尾。挂中文扫描与输入框上下文圆环。
 */
  window.__AGY_PLUGIN_CTX__ = {
    product: 'agy-plugin',
    version: PATCH_VERSION,
    modules: Object.assign({}, MODULES),
    dict: DICT,
    onCleanup(fn) {
      if (typeof fn === 'function' && Array.isArray(window.__ag_cleanup_fns)) window.__ag_cleanup_fns.push(fn);
    }
  };

  function finishDomMount() {
    if (ENABLED && typeof agySettingsStart === 'function') {
      window.__AGY_PLUGIN_CTX__.onCleanup(agySettingsDispose);
      agySettingsStart();
    }
    if (MODULES.contextUsage && typeof agCtxStart === 'function') {
      window.__AGY_PLUGIN_CTX__.onCleanup(agCtxDispose);
      agCtxStart();
    }
    if (MODULES.navigator && typeof agNavStart === 'function') {
      window.__AGY_PLUGIN_CTX__.onCleanup(agNavDispose);
      agNavStart();
    }
    if (MODULES.pixelPets && typeof agyPixelPetsStart === 'function') {
      window.__AGY_PLUGIN_CTX__.onCleanup(agyPixelPetsDispose);
      agyPixelPetsStart();
    }
    if (MODULES.effortSlider && typeof agyEffortStart === 'function') {
      window.__AGY_PLUGIN_CTX__.onCleanup(agyEffortDispose);
      agyEffortStart();
    }
    if (MODULES.fileMenu && typeof agyFileMenuStart === 'function') {
      window.__AGY_PLUGIN_CTX__.onCleanup(agyFileMenuDispose);
      agyFileMenuStart();
    }
    if (MODULES.taskProgress && typeof agyTaskCardStart === 'function') {
      window.__AGY_PLUGIN_CTX__.onCleanup(agyTaskCardDispose);
      agyTaskCardStart();
    }
    if (MODULES.i18n && document.body && typeof scanBodyFn === 'function') {
      scanBodyFn(document.body);
      if (window.__ag_i18n_observer && typeof I18N_OBS_OPTS !== 'undefined') {
        try {
          window.__ag_i18n_observer.observe(document.body, I18N_OBS_OPTS);
        } catch (e) {}
      }
    } else if (document.body) {
      restoreAllTranslations(document.body);
    }
  }

  if (!document.body) {
    window.__ag_dcl_handler = () => {
      window.__ag_body_ready = true;
      finishDomMount();
    };
    window.addEventListener('DOMContentLoaded', window.__ag_dcl_handler, { once: true });
  } else {
    window.__ag_body_ready = true;
    finishDomMount();
  }

  window.__agy_plugin_active = true;
  window.__agy_plugin_version = PATCH_VERSION;
  window.__ag_patch_version = PATCH_VERSION;
})(__AG_BOOT_PAYLOAD__);
