/**
 * 更新链路：semver、manifest diff、检查与 SHA-256 校验应用。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  parseSemver,
  compareSemver,
  buildRawUrl,
  diffManifestFiles,
  checkForUpdates,
  applyPluginUpdate
} from '../core/daemon/updater.mjs';

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function makeTarget({ version = '0.1.0', fileText = 'old' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-update-'));
  fs.mkdirSync(path.join(dir, 'core', 'runtime'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'core', 'runtime', 'x.js'), fileText);
  fs.writeFileSync(
    path.join(dir, 'core', 'manifest.json'),
    JSON.stringify(
      {
        name: 'agy-plugin',
        version,
        files: { 'runtime/x.js': { sha256: sha256(fileText), bytes: Buffer.byteLength(fileText) } }
      },
      null,
      2
    )
  );
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'agy-plugin', version }, null, 2));
  return dir;
}

test('semver parsing and comparison', () => {
  assert.deepEqual(parseSemver('v1.2.3-beta'), [1, 2, 3]);
  assert.equal(parseSemver('bad'), null);
  assert.equal(compareSemver('1.2.3', '1.2.4'), -1);
  assert.equal(compareSemver('2.0.0', '1.9.9'), 1);
  assert.equal(compareSemver('1.2.3', 'v1.2.3'), 0);
});

test('raw URL validates owner/repo and ref', () => {
  assert.equal(
    buildRawUrl('owner/repo', 'main', 'core/manifest.json'),
    'https://raw.githubusercontent.com/owner/repo/main/core/manifest.json'
  );
  assert.throws(() => buildRawUrl('bad', 'main', 'x'), /owner\/repo/);
  assert.throws(() => buildRawUrl('owner/repo', '../evil', 'x'), /分支/);
});

test('manifest diff reports changed and added files', () => {
  const diff = diffManifestFiles(
    { files: { 'a.js': { sha256: '1' }, 'b.js': { sha256: '2' } } },
    { files: { 'a.js': { sha256: '9' }, 'c.js': { sha256: '3' }, '../bad': { sha256: '4' } } }
  );
  assert.deepEqual(diff.changed, ['a.js']);
  assert.deepEqual(diff.added, ['c.js']);
  assert.equal(diff.totalDiff, 2);
});

test('checkForUpdates reports not_configured without a repo', async () => {
  const dir = makeTarget();
  const res = await checkForUpdates({ repo: '', targetDir: dir });
  assert.equal(res.ok, false);
  assert.equal(res.status, 'not_configured');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('checkForUpdates detects a newer remote manifest and main diff', async () => {
  const dir = makeTarget({ version: '0.1.0', fileText: 'old' });
  const remote = {
    name: 'agy-plugin',
    version: '0.2.0',
    files: { 'runtime/x.js': { sha256: sha256('new'), bytes: 3 } }
  };
  const res = await checkForUpdates({
    repo: 'owner/repo',
    targetDir: dir,
    fetchJson: async (url) => {
      if (url.includes('core/manifest.json')) return remote;
      return { tag_name: 'v0.2.0', html_url: 'https://example.com/release', published_at: '2026-01-01' };
    }
  });
  assert.equal(res.ok, true);
  assert.equal(res.status, 'update_available');
  assert.equal(res.latestVersion, '0.2.0');
  assert.equal(res.changedCount, 1);
  assert.equal(res.releaseUrl, 'https://example.com/release');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('applyPluginUpdate verifies SHA-256, backs up and replaces core', async () => {
  const dir = makeTarget({ fileText: 'old' });
  fs.writeFileSync(path.join(dir, 'user.json'), 'keep');
  const next = Buffer.from('new content');
  const remote = {
    name: 'agy-plugin',
    version: '0.2.0',
    files: { 'runtime/x.js': { sha256: sha256(next), bytes: next.length } }
  };
  const res = await applyPluginUpdate({
    repo: 'owner/repo',
    targetDir: dir,
    scheduleRestart: false,
    fetchJson: async () => remote,
    fetchBuffer: async (url) => {
      if (url.endsWith('core/manifest.json')) return Buffer.from(JSON.stringify(remote));
      if (url.endsWith('core/runtime/x.js')) return next;
      if (url.endsWith('package.json')) return Buffer.from(JSON.stringify({ version: '0.2.0' }));
      if (url.endsWith('install.mjs')) return Buffer.from('// install');
      throw new Error(`unexpected ${url}`);
    }
  });
  assert.equal(res.ok, true);
  assert.equal(res.version, '0.2.0');
  assert.equal(fs.readFileSync(path.join(dir, 'core', 'runtime', 'x.js'), 'utf8'), 'new content');
  assert.equal(fs.readFileSync(path.join(dir, 'user.json'), 'utf8'), 'keep');
  assert.ok(fs.existsSync(path.join(dir, 'core.prev', 'runtime', 'x.js')));
  assert.ok(res.backupDir && fs.existsSync(res.backupDir));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('applyPluginUpdate rejects a SHA-256 mismatch without touching core', async () => {
  const dir = makeTarget({ fileText: 'old' });
  const remote = {
    name: 'agy-plugin',
    version: '0.2.0',
    files: { 'runtime/x.js': { sha256: sha256('expected'), bytes: 8 } }
  };
  const res = await applyPluginUpdate({
    repo: 'owner/repo',
    targetDir: dir,
    scheduleRestart: false,
    fetchJson: async () => remote,
    fetchBuffer: async (url) => {
      if (url.endsWith('core/manifest.json')) return Buffer.from(JSON.stringify(remote));
      if (url.endsWith('core/runtime/x.js')) return Buffer.from('tampered');
      throw new Error(`unexpected ${url}`);
    }
  });
  assert.equal(res.ok, false);
  assert.match(res.error, /SHA-256/);
  assert.equal(fs.readFileSync(path.join(dir, 'core', 'runtime', 'x.js'), 'utf8'), 'old');
  fs.rmSync(dir, { recursive: true, force: true });
});
