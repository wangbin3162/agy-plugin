/**
 * 版本检查与自更新：从配置的 GitHub 仓库读取 core/manifest.json，
 * 逐文件校验 SHA-256 后替换 core/，保留 user/，并调用 install.mjs 重启 daemon。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

export const DEFAULT_BRANCH = 'main';
export const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const SAFE_REL_PATH_RE = /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,180}$/;
const SAFE_REF_RE = /^[a-zA-Z0-9._/-]{1,64}$/;
const TOP_LEVEL_FILES = ['package.json', 'install.mjs', 'README.md'];

export function parseSemver(raw) {
  const m = String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

export function isSafeManifestRelPath(relPath) {
  const s = String(relPath || '').trim();
  if (!s || s.startsWith('/') || s.includes('..') || s.includes('\\')) return false;
  return SAFE_REL_PATH_RE.test(s);
}

export function buildRawUrl(repo, ref, relPath) {
  const cleanRepo = String(repo || '').trim();
  if (!REPO_RE.test(cleanRepo)) throw new Error('更新源必须是 owner/repo');
  const cleanRef = String(ref || DEFAULT_BRANCH).trim();
  if (!SAFE_REF_RE.test(cleanRef) || cleanRef.includes('..')) throw new Error('非法分支名');
  const cleanPath = String(relPath || '').replace(/^\/+/, '');
  return `https://raw.githubusercontent.com/${cleanRepo}/${encodeURIComponent(cleanRef)}/${cleanPath}`;
}

export function readInstalledManifest(targetDir) {
  const manifestPath = path.join(targetDir, 'core', 'manifest.json');
  const pkgPath = path.join(targetDir, 'package.json');
  let manifest = null;
  let version = '0.0.0';
  try {
    if (fs.existsSync(manifestPath)) {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (manifest && typeof manifest.version === 'string') version = manifest.version;
    }
  } catch {}
  try {
    if (version === '0.0.0' && fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (pkg && typeof pkg.version === 'string') version = pkg.version;
    }
  } catch {}
  return { version, manifest };
}

export function diffManifestFiles(localManifest, remoteManifest) {
  const localFiles = localManifest && localManifest.files && typeof localManifest.files === 'object' ? localManifest.files : {};
  const remoteFiles =
    remoteManifest && remoteManifest.files && typeof remoteManifest.files === 'object' ? remoteManifest.files : {};
  const changed = [];
  const added = [];
  for (const [rel, meta] of Object.entries(remoteFiles)) {
    if (!isSafeManifestRelPath(rel) || !meta || typeof meta.sha256 !== 'string') continue;
    if (Object.prototype.hasOwnProperty.call(localFiles, rel)) {
      if (localFiles[rel]?.sha256 !== meta.sha256) changed.push(rel);
    } else {
      added.push(rel);
    }
  }
  return { changed, added, totalDiff: changed.length + added.length };
}

async function defaultFetchJson(url, { timeoutMs = 10000, headers = {} } = {}) {
  const res = await fetch(url, {
    headers: Object.assign({ 'User-Agent': 'agy-plugin-updater' }, headers),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

async function defaultFetchBuffer(url, { timeoutMs = 15000 } = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'agy-plugin-updater' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

export async function checkForUpdates({
  repo = '',
  targetDir,
  branch = DEFAULT_BRANCH,
  fetchJson = defaultFetchJson
} = {}) {
  const repoName = String(repo || '').trim();
  const installed = readInstalledManifest(targetDir);
  if (!REPO_RE.test(repoName)) {
    return {
      ok: false,
      status: 'not_configured',
      currentVersion: installed.version,
      latestVersion: '',
      updateAvailable: false,
      canSyncMain: false,
      changedCount: 0,
      targetRef: branch,
      releaseUrl: '',
      error: ''
    };
  }

  let remoteManifest;
  try {
    remoteManifest = await fetchJson(buildRawUrl(repoName, branch, 'core/manifest.json'), { timeoutMs: 10000 });
  } catch (err) {
    return {
      ok: false,
      status: 'error',
      currentVersion: installed.version,
      latestVersion: '',
      updateAvailable: false,
      canSyncMain: false,
      changedCount: 0,
      targetRef: branch,
      releaseUrl: `https://github.com/${repoName}/releases`,
      error: err?.message || String(err || 'Network error')
    };
  }

  let releaseMeta = null;
  try {
    const rel = await fetchJson(`https://api.github.com/repos/${repoName}/releases/latest`, {
      timeoutMs: 5000,
      headers: { Accept: 'application/vnd.github+json' }
    });
    if (rel && typeof rel.tag_name === 'string') {
      releaseMeta = {
        tagName: rel.tag_name,
        version: rel.tag_name.replace(/^v/i, ''),
        htmlUrl: typeof rel.html_url === 'string' ? rel.html_url : `https://github.com/${repoName}/releases`,
        publishedAt: typeof rel.published_at === 'string' ? rel.published_at : ''
      };
    }
  } catch {}

  const remoteMainVersion =
    remoteManifest && typeof remoteManifest.version === 'string' ? remoteManifest.version : installed.version;
  const latestVersion =
    releaseMeta && compareSemver(releaseMeta.version, remoteMainVersion) > 0 ? releaseMeta.version : remoteMainVersion;
  const cmp = compareSemver(latestVersion, installed.version);
  const diff = diffManifestFiles(installed.manifest, remoteManifest);

  let status = 'up_to_date';
  let updateAvailable = false;
  let canSyncMain = false;
  let targetRef = branch;
  if (cmp > 0) {
    status = 'update_available';
    updateAvailable = true;
    targetRef = releaseMeta && releaseMeta.tagName ? releaseMeta.tagName : branch;
  } else if (cmp < 0) {
    status = 'ahead';
  } else if (diff.totalDiff > 0) {
    status = 'main_diff';
    canSyncMain = true;
  }

  return {
    ok: true,
    status,
    currentVersion: installed.version,
    latestVersion,
    updateAvailable,
    canSyncMain,
    changedCount: diff.totalDiff,
    targetRef,
    releaseUrl: releaseMeta?.htmlUrl || `https://github.com/${repoName}/releases`,
    publishedAt: releaseMeta?.publishedAt || '',
    error: ''
  };
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const item of fs.readdirSync(src)) {
    const s = path.join(src, item);
    const d = path.join(dest, item);
    if (fs.statSync(s).isDirectory()) copyDirRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

function verifyBufferSha256(buf, expected) {
  const actual = crypto.createHash('sha256').update(buf).digest('hex');
  if (actual === expected) return { ok: true, buf };
  try {
    const text = buf.toString('utf8');
    if (text.includes('\r\n')) {
      const lf = Buffer.from(text.replace(/\r\n/g, '\n'), 'utf8');
      if (crypto.createHash('sha256').update(lf).digest('hex') === expected) return { ok: true, buf: lf };
    }
  } catch {}
  return { ok: false, actual };
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      const cur = items[idx];
      idx += 1;
      await worker(cur);
    }
  });
  await Promise.all(runners);
}

export async function applyPluginUpdate({
  repo = '',
  targetDir,
  ref = DEFAULT_BRANCH,
  fetchJson = defaultFetchJson,
  fetchBuffer = defaultFetchBuffer,
  scheduleRestart = true
} = {}) {
  const repoName = String(repo || '').trim();
  if (!REPO_RE.test(repoName)) {
    return { ok: false, applied: false, error: '更新源必须是 owner/repo', version: '', filesUpdated: 0 };
  }
  const cleanRef = String(ref || DEFAULT_BRANCH).trim();
  if (!SAFE_REF_RE.test(cleanRef) || cleanRef.includes('..')) {
    return { ok: false, applied: false, error: '非法分支名', version: '', filesUpdated: 0 };
  }

  const installed = readInstalledManifest(targetDir);
  const targetCore = path.join(targetDir, 'core');
  const stageDir = path.join(targetDir, `.update-stage-${Date.now()}`);
  const backupsDir = path.join(targetDir, 'backups');
  const targetPrev = path.join(targetDir, 'core.prev');

  try {
    const remoteManifest = await fetchJson(buildRawUrl(repoName, cleanRef, 'core/manifest.json'), { timeoutMs: 12000 });
    if (!remoteManifest || typeof remoteManifest !== 'object' || !remoteManifest.files) {
      throw new Error('远端 core/manifest.json 无效');
    }
    const entries = Object.entries(remoteManifest.files);
    if (entries.length === 0) throw new Error('远端 manifest 没有文件');

    const stageCore = path.join(stageDir, 'core');
    fs.mkdirSync(stageCore, { recursive: true });
    const verified = {};
    await runPool(entries, 6, async ([rel, meta]) => {
      if (!isSafeManifestRelPath(rel) || !meta || typeof meta.sha256 !== 'string') {
        throw new Error(`非法 manifest 条目: ${rel}`);
      }
      const buf = await fetchBuffer(buildRawUrl(repoName, cleanRef, `core/${rel}`), { timeoutMs: 15000 });
      const check = verifyBufferSha256(buf, meta.sha256);
      if (!check.ok) throw new Error(`SHA-256 不匹配: core/${rel}`);
      const out = path.join(stageCore, rel);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, check.buf);
      verified[rel] = { sha256: meta.sha256, bytes: check.buf.length };
    });
    fs.writeFileSync(
      path.join(stageCore, 'manifest.json'),
      `${JSON.stringify(Object.assign({}, remoteManifest, { files: verified }), null, 2)}\n`,
      'utf8'
    );

    const stageTop = path.join(stageDir, 'top');
    fs.mkdirSync(stageTop, { recursive: true });
    for (const file of TOP_LEVEL_FILES) {
      try {
        const buf = await fetchBuffer(buildRawUrl(repoName, cleanRef, file), { timeoutMs: 10000 });
        if (file === 'package.json') JSON.parse(buf.toString('utf8'));
        fs.writeFileSync(path.join(stageTop, file), buf);
      } catch (err) {
        if (file === 'install.mjs') throw err;
      }
    }

    let backupDir = null;
    if (fs.existsSync(targetCore)) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      backupDir = path.join(backupsDir, stamp);
      fs.mkdirSync(backupsDir, { recursive: true });
      copyDirRecursive(targetCore, backupDir);
      fs.rmSync(targetPrev, { recursive: true, force: true });
      copyDirRecursive(targetCore, targetPrev);
    }

    fs.rmSync(targetCore, { recursive: true, force: true });
    copyDirRecursive(stageCore, targetCore);
    for (const file of TOP_LEVEL_FILES) {
      const staged = path.join(stageTop, file);
      if (fs.existsSync(staged)) fs.copyFileSync(staged, path.join(targetDir, file));
    }
    fs.rmSync(stageDir, { recursive: true, force: true });

    if (scheduleRestart) {
      const installScript = path.join(targetDir, 'install.mjs');
      if (fs.existsSync(installScript)) {
        setTimeout(() => {
          let logFd = null;
          try {
            logFd = fs.openSync(path.join(targetDir, 'last-update.log'), 'w');
          } catch {
            logFd = null;
          }
          try {
            const child = spawn(
              process.execPath,
              ['--disable-warning=ExperimentalWarning', installScript, 'install', '--target-dir', targetDir],
              {
                detached: true,
                stdio: logFd !== null ? ['ignore', logFd, logFd] : 'ignore',
                windowsHide: true,
                env: Object.assign({}, process.env, { AGY_FROM_UPDATER: '1' })
              }
            );
            child.unref();
          } catch {}
          if (logFd !== null) {
            try {
              fs.closeSync(logFd);
            } catch {}
          }
        }, 350);
      }
    }

    return {
      ok: true,
      applied: true,
      previousVersion: installed.version,
      version: String(remoteManifest.version || installed.version),
      filesUpdated: entries.length,
      backupDir,
      restarting: Boolean(scheduleRestart),
      error: ''
    };
  } catch (err) {
    try {
      if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true });
    } catch {}
    return {
      ok: false,
      applied: false,
      previousVersion: installed.version,
      version: installed.version,
      filesUpdated: 0,
      backupDir: null,
      restarting: false,
      error: err?.message || String(err || 'Update failed')
    };
  }
}
