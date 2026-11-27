/**
 * 本包捆绑中文界面、输入框上下文圆环、概览上下文面板与思考强度滑块。
 * 运行时文件顺序必须与语法检查、拼包顺序一致。
 */
export const BUNDLED_FEATURES = Object.freeze(['i18n', 'contextUsage', 'contextOverview', 'effortSlider']);

export const RUNTIME_FILES = Object.freeze([
  '00-head.js',
  '60-i18n-engine.js',
  '65-context-ring.js',
  '70-context-overview.js',
  '71-effort-slider-vendor.js',
  '72-effort-slider.js',
  '75-settings-ui.js',
  '80-turn-navigator.js',
  '90-tail.js'
]);

export const STYLE_FILES = Object.freeze([
  '00-context-ring.css',
  '10-settings-ui.css',
  '20-context-overview.css',
  '20-turn-nav.css',
  '30-effort-slider.css'
]);

export const CORE_DATA_FILES = Object.freeze(['i18n.json']);
