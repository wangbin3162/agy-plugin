/**
 * core/manifest.json：对 core/ 下文件做 SHA-256，供 doctor 发现被改过的注入脚本。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SERVICE_IDS } from '../identity.mjs';

export function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function walkRelativeCoreFiles(coreDir, subDir = '', out = []) {
  const fullDir = subDir ? path.join(coreDir, subDir) : coreDir;
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    if (!subDir && entry.name === 'manifest.json') continue;
    const rel = subDir ? `${subDir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walkRelativeCoreFiles(coreDir, rel, out);
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}

function readPackageMeta(baseDir) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(baseDir, 'package.json'), 'utf8'));
    return { name: pkg.name || SERVICE_IDS.productName, version: pkg.version || '0.1.0' };
  } catch {
    return { name: SERVICE_IDS.productName, version: '0.1.0' };
  }
}

export function buildManifest(baseDir) {
  const coreDir = path.join(baseDir, 'core');
  if (!fs.existsSync(coreDir)) throw new Error(`Missing core directory: ${coreDir}`);
  const relFiles = walkRelativeCoreFiles(coreDir).sort((a, b) => a.localeCompare(b));
  const entries = {};
  for (const rel of relFiles) {
    const p = path.join(coreDir, rel);
    entries[rel] = { sha256: sha256File(p), bytes: fs.statSync(p).size };
  }
  const meta = readPackageMeta(baseDir);
  const manifest = {
    name: meta.name,
    version: meta.version,
    minNodeVersion: SERVICE_IDS.minNodeVersion,
    files: entries
  };
  fs.writeFileSync(path.join(coreDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return manifest;
}

export function verifyCoreIntegrity(baseDir) {
  const coreDir = path.join(baseDir, 'core');
  const manifestPath = path.join(coreDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) return { ok: false, reason: 'missing manifest.json', modified: [] };
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const modified = [];
  const expectedFiles = manifest.files || {};

  for (const [rel, meta] of Object.entries(expectedFiles)) {
    const p = path.join(coreDir, rel);
    if (!fs.existsSync(p)) {
      modified.push({ file: rel, status: 'missing' });
      continue;
    }
    let actualHash = sha256File(p);
    if (actualHash !== meta.sha256) {
      try {
        const rawText = fs.readFileSync(p, 'utf8');
        if (rawText.includes('\r\n')) {
          const lfText = rawText.replace(/\r\n/g, '\n');
          const lfHash = crypto.createHash('sha256').update(Buffer.from(lfText, 'utf8')).digest('hex');
          if (lfHash === meta.sha256) {
            fs.writeFileSync(p, lfText, 'utf8');
            actualHash = lfHash;
          }
        }
      } catch {}
    }
    if (actualHash !== meta.sha256) {
      modified.push({ file: rel, status: 'modified', expected: meta.sha256, actual: actualHash });
    }
  }

  for (const rel of walkRelativeCoreFiles(coreDir)) {
    if (!Object.prototype.hasOwnProperty.call(expectedFiles, rel)) {
      modified.push({ file: rel, status: 'untracked' });
    }
  }
  return { ok: modified.length === 0, manifest, modified };
}
