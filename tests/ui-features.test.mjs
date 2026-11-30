/**
 * 任务清单、对话编号和产出物文件名的纯判断。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  artifactFileName,
  classifyRetry,
  collectPathCandidates,
  parseActiveCascadeId,
  parseChecklist
} from '../core/lib/ui-features.mjs';

test('cascade id is read from conversation routes only', () => {
  assert.equal(parseActiveCascadeId('/c/abcdef12-3456-7890-abcd-ef1234567890'), 'abcdef12-3456-7890-abcd-ef1234567890');
  assert.equal(parseActiveCascadeId('/battle/abcdef12-3456-7890-abcd-ef1234567890?x=1'), 'abcdef12-3456-7890-abcd-ef1234567890');
  assert.equal(parseActiveCascadeId('/c/../etc'), '');
  assert.equal(parseActiveCascadeId('/settings'), '');
});

test('checklist keeps only the leaf items', () => {
  const items = parseChecklist('- [x] 父项\n  - [ ] 子项\n- [/] 正在做');
  assert.deepEqual(items, [
    { title: '子项', status: 'pending' },
    { title: '正在做', status: 'active' }
  ]);
});

test('retry text maps to a short reason and drops unknown errors', () => {
  assert.equal(classifyRetry('HTTP 429 rate limit'), '限流或配额不足');
  assert.equal(classifyRetry('something unexpected happened'), '');
});

test('path collection reads nested artifact fields and ignores network paths', () => {
  const found = collectPathCandidates({
    artifact: { path: '/Users/me/proj/a.md', extra: 'nope' },
    uri: 'file:///Users/me/proj/b.png',
    source: '\\\\server\\share\\c'
  });
  assert.deepEqual(found, ['file:///Users/me/proj/b.png', '/Users/me/proj/a.md']);
  assert.equal(artifactFileName(' plan.md '), 'plan.md');
  assert.equal(artifactFileName('../plan.md'), '');
  assert.equal(artifactFileName('notes'), '');
});
