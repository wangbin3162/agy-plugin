/**
 * 访达定位只接受本机绝对路径，产出物只在指定对话目录内查找。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { locateRequested, resolveArtifactFile, resolveLocalFilePath, revealRequested } from '../core/daemon/file-actions.mjs';

const CASCADE_ID = 'abcdef12-3456-7890-abcd-ef1234567890';

test('local path resolver rejects UNC, relative, remote and control characters', () => {
  assert.throws(() => resolveLocalFilePath('\\\\server\\share\\a.md'), /网络路径/);
  assert.throws(() => resolveLocalFilePath('notes.md'), /绝对路径/);
  assert.throws(() => resolveLocalFilePath('file://files.example/tmp/a.md'), /远程/);
  assert.throws(() => resolveLocalFilePath('/tmp/a\u0000b'), /控制字符/);
});

test('reveal selects an existing file with open -R and does not use a shell', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-reveal-'));
  const file = path.join(dir, 'note.md');
  fs.writeFileSync(file, 'x');
  const calls = [];
  try {
    const revealed = await revealRequested(
      { path: file },
      {
        platform: 'darwin',
        execFn: async (cmd, args) => {
          calls.push({ cmd, args });
        }
      }
    );
    assert.equal(revealed.path, file);
    assert.equal(revealed.directory, dir);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].cmd, '/usr/bin/open');
    assert.deepEqual(calls[0].args, ['-R', file]);
    await assert.rejects(
      () => revealRequested({ path: path.join(dir, 'missing.md') }, { platform: 'darwin', execFn: async () => {} }),
      /文件不存在/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('artifact reveal stays inside the conversation directory', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-brain-'));
  const dir = path.join(root, CASCADE_ID);
  fs.mkdirSync(dir);
  const artifact = path.join(dir, 'plan.md');
  fs.writeFileSync(artifact, 'x');
  fs.writeFileSync(path.join(root, 'secret.md'), 'no');
  try {
    assert.equal(resolveArtifactFile(CASCADE_ID, 'plan.md', { roots: [root] }), artifact);
    assert.throws(() => resolveArtifactFile(CASCADE_ID, '../secret.md', { roots: [root] }), /无效的产出物名称/);
    assert.throws(() => resolveArtifactFile('../' + CASCADE_ID, 'plan.md', { roots: [root] }), /无效的对话编号/);
    fs.symlinkSync(path.join(root, 'secret.md'), path.join(dir, 'link.md'));
    assert.throws(() => resolveArtifactFile(CASCADE_ID, 'link.md', { roots: [root] }), /路径越界/);
    const located = await locateRequested({ artifact: { cascadeId: CASCADE_ID, name: 'plan.md' } }, { roots: [root] });
    assert.equal(located.path, artifact);
    assert.equal(located.directory, dir);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
