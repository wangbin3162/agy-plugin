/**
 * 上下文悬停明细：格式与 HTML 结构测试。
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

function payload(overrides = {}) {
  return {
    cid: CID,
    hasData: true,
    hasUsage: true,
    ctx: 276090,
    limit: 512000,
    pct: 54,
    pctExact: 53.9,
    model: 'Gemini 4 Neon (High)',
    inputTokens: 2617,
    cacheReadTokens: 273473,
    compactions: 6,
    categories: [
      { key: 'system-prompt', label: 'System Prompt', tokens: 6090 },
      { key: 'chat-messages', label: 'Chat Messages', tokens: 260000 },
      { key: 'tools', label: 'Tools', tokens: 10000 },
      { key: 'mcp-tools', label: 'Mcp Tools', tokens: 341 }
    ],
    ...overrides
  };
}

function loadDetails(zh = true) {
  const source = fs.readFileSync(path.join(ROOT_DIR, 'core', 'runtime', '70-context-overview.js'), 'utf8');
  const window = {};
  const sandbox = {
    console,
    Math,
    Number,
    String,
    Object,
    Array,
    JSON,
    MODULES: { i18n: zh },
    window
  };
  vm.createContext(sandbox);
  vm.runInContext(`${source}\nglobalThis.__api = window.__agy_context_details_helpers;`, sandbox);
  return sandbox.__api;
}

test('detail formatting and labels align with the reference card', () => {
  const api = loadDetails();
  assert.equal(api.formatTokens(709500), '709.5k');
  assert.equal(api.formatTokens(786400), '786.4k');
  assert.equal(api.formatTokens(512), '512');
  assert.equal(api.formatPct(90.2), '90.2%');
  assert.equal(api.formatPct(0), '0.0%');
  assert.equal(api.label('system-prompt', 'System Prompt'), '系统提示');
  assert.equal(api.label('mcp-tools', 'Mcp Tools'), 'MCP Tools');
});

test('detail html renders the context card without a subagent list', () => {
  const api = loadDetails();
  const html = api.buildHtml(payload());
  assert.match(html, /class="agy-ctxov"/);
  assert.match(html, /上下文窗口/);
  assert.match(html, /已压缩 6 次/);
  assert.match(html, /消息/);
  assert.match(html, /系统提示/);
  assert.match(html, /MCP Tools/);
  assert.match(html, /缓存复用上下文/);
  assert.match(html, /本步新增输入/);
  assert.match(html, /剩余空间/);
  assert.match(html, /Gemini 4 Neon/);
  assert.doesNotMatch(html, /子智能体上下文/);
  assert.ok(html.indexOf('消息') < html.indexOf('系统提示'));
  assert.ok(html.indexOf('系统提示') < html.indexOf('系统工具'));
});

test('detail card supports English labels when i18n is off', () => {
  const api = loadDetails(false);
  const html = api.buildHtml(payload());
  assert.match(html, /Context window/);
  assert.match(html, /Messages/);
  assert.match(html, /Cached context/);
  assert.match(html, /Free space/);
  assert.doesNotMatch(html, /上下文窗口/);
});
