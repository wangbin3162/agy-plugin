#!/usr/bin/env node
/**
 * 静态检查：.mjs 语法、运行时拼包语法、词典与样式完整性。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RUNTIME_FILES, STYLE_FILES } from '../core/installer/features.mjs';
import { buildUiLibPrelude } from '../core/daemon/paths.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '.git', '_reference', 'backups', 'dist']);

function walk(dir, suffix, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), suffix, out);
    } else if (entry.isFile() && entry.name.endsWith(suffix)) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function checkFile(file) {
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (res.status !== 0) {
    process.stderr.write(res.stderr || `语法检查失败: ${file}\n`);
    return false;
  }
  return true;
}

let ok = true;
const mjsFiles = [path.join(ROOT_DIR, 'install.mjs'), ...walk(path.join(ROOT_DIR, 'core'), '.mjs'), ...walk(path.join(ROOT_DIR, 'tests'), '.mjs')];
for (const file of mjsFiles) {
  if (!checkFile(file)) ok = false;
}

const runtimeDir = path.join(ROOT_DIR, 'core', 'runtime');
const runtimeSource = RUNTIME_FILES.map((name) => {
  const file = path.join(runtimeDir, name);
  if (!fs.existsSync(file)) {
    console.error(`缺少运行时文件: ${path.relative(ROOT_DIR, file)}`);
    ok = false;
    return '';
  }
  return fs.readFileSync(file, 'utf8');
}).join('\n');

if (runtimeSource) {
  const res = spawnSync(process.execPath, ['--input-type=commonjs', '--check'], {
    input: `${buildUiLibPrelude()}const __AG_BOOT_PAYLOAD__ = {};\n${runtimeSource}`,
    encoding: 'utf8'
  });
  if (res.status !== 0) {
    process.stderr.write(res.stderr || '运行时拼包语法检查失败\n');
    ok = false;
  }
}

for (const name of STYLE_FILES) {
  const file = path.join(ROOT_DIR, 'core', 'styles', name);
  if (!fs.existsSync(file) || fs.statSync(file).size === 0) {
    console.error(`缺少样式文件: ${path.relative(ROOT_DIR, file)}`);
    ok = false;
  }
}

try {
  const dict = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'core', 'i18n.json'), 'utf8'));
  const count = Object.keys(dict).length;
  if (count < 800) {
    console.error(`i18n 词典条目过少: ${count}`);
    ok = false;
  }
} catch (err) {
  console.error(`i18n 词典不可解析: ${err.message}`);
  ok = false;
}

if (ok) {
  console.log(`check ok：${mjsFiles.length} 个 .mjs，运行时 ${RUNTIME_FILES.length} 段，样式 ${STYLE_FILES.length} 个`);
} else {
  process.exitCode = 1;
}
