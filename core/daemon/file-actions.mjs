/**
 * 右键菜单的本地文件定位。只接受绝对路径或 file://，用 execFile 调用 /usr/bin/open，不经过 shell。
 * 产出物没有工作区 file:// 时，只在对应对话的 brain 目录里按文件名查找。
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const LINE_ANCHOR_RE = /#(?:L?\d+(?::C?\d+)?(?:-L?\d+(?::C?\d+)?)?)$/i;
const LOOPBACK_HOSTS = new Set(['', 'localhost', '127.0.0.1', '[::1]', '::1']);

function defaultBrainRoots() {
  const home = os.homedir();
  return [
    path.join(home, '.gemini', 'antigravity', 'brain'),
    path.join(home, '.gemini', 'antigravity-insiders', 'brain')
  ];
}

export function stripLineAnchor(raw = '') {
  return String(raw || '').replace(LINE_ANCHOR_RE, '');
}

export function resolveLocalFilePath(rawUri = '', { platform = process.platform } = {}) {
  const input = String(rawUri || '').trim();
  if (!input) throw new Error('路径为空');
  if (/[\u0000-\u001f\u007f]/.test(input)) throw new Error('路径含有控制字符');
  if (/^(?:\\\\|\/\/)/.test(input)) throw new Error('不支持网络路径');

  let fsPath = '';
  if (/^file:\/\//i.test(input)) {
    const withoutAnchor = stripLineAnchor(input);
    const queryIdx = withoutAnchor.indexOf('?');
    const withoutQuery = queryIdx >= 0 ? withoutAnchor.slice(0, queryIdx) : withoutAnchor;
    let parsed;
    try {
      parsed = new URL(withoutQuery.replace(/#/g, '%23'));
    } catch {
      throw new Error('无效的 file URI');
    }
    if (parsed.protocol !== 'file:') throw new Error('只接受本地 file URI');
    const host = String(parsed.hostname || '').trim().toLowerCase();
    if (!LOOPBACK_HOSTS.has(host)) throw new Error('不接受远程 file URI');
    fsPath = fileURLToPath(parsed);
  } else if (/^[a-zA-Z]:[\\/]/.test(input) || (platform !== 'win32' && input.startsWith('/')) || path.isAbsolute(input)) {
    fsPath = stripLineAnchor(input);
  } else {
    throw new Error('只接受本机绝对路径');
  }

  const normalized = path.resolve(fsPath);
  if (/[\u0000-\u001f\u007f]/.test(normalized)) throw new Error('路径含有控制字符');
  if (!path.isAbsolute(normalized)) throw new Error('只接受本机绝对路径');
  return normalized;
}

export function inspectLocalPath(rawUri = '', opts = {}) {
  const localPath = resolveLocalFilePath(rawUri, opts);
  const existsFn = opts.exists || fs.existsSync;
  const statFn = opts.stat || fs.statSync;
  const exists = existsFn(localPath);
  let isDirectory = false;
  if (exists) {
    try {
      isDirectory = statFn(localPath).isDirectory();
    } catch {
      isDirectory = false;
    }
  }
  return {
    path: localPath,
    exists,
    isDirectory,
    directory: isDirectory ? localPath : path.dirname(localPath)
  };
}

export function resolveArtifactFile(cascadeId, name, opts = {}) {
  const id = String(cascadeId || '').trim();
  if (!/^[A-Za-z0-9-]{8,80}$/.test(id)) throw new Error('无效的对话编号');
  const base = String(name || '').trim();
  if (!base || base.length > 180 || base.startsWith('.')) throw new Error('无效的产出物名称');
  if (base !== path.basename(base) || /[\u0000-\u001f/\\]/.test(base)) throw new Error('无效的产出物名称');
  if (!/^[^/\\]+\.[A-Za-z0-9]{1,12}$/.test(base)) throw new Error('无效的产出物名称');

  const roots = Array.isArray(opts.roots) && opts.roots.length ? opts.roots : defaultBrainRoots();
  const existsFn = opts.exists || fs.existsSync;
  const statFn = opts.stat || fs.statSync;
  const realpathFn = opts.realpath || fs.realpathSync;
  let sawRoot = false;
  for (let i = 0; i < roots.length; i++) {
    const root = path.resolve(String(roots[i] || ''));
    const dir = path.resolve(root, id);
    if (dir !== root && !dir.startsWith(root + path.sep)) throw new Error('路径越界');
    if (!existsFn(dir)) continue;
    sawRoot = true;
    const file = path.resolve(dir, base);
    if (!file.startsWith(dir + path.sep)) throw new Error('路径越界');
    if (!existsFn(file)) continue;
    let info;
    try {
      info = statFn(file);
    } catch {
      continue;
    }
    if (!info.isFile()) continue;
    let realDir = dir;
    let realFile = file;
    try {
      realDir = realpathFn(dir);
      realFile = realpathFn(file);
    } catch {
      throw new Error('无法确认产出物路径');
    }
    if (realFile !== realDir && !realFile.startsWith(realDir + path.sep)) throw new Error('路径越界');
    return file;
  }
  throw new Error(sawRoot ? '未找到产出物文件' : '未找到该对话的产出物目录');
}

async function openInFinder(info, opts = {}) {
  const platform = opts.platform || process.platform;
  if (platform !== 'darwin') throw new Error('当前只支持在 macOS 访达中定位');
  const execFn = opts.execFn || execFileAsync;
  const args = info.isDirectory ? [info.path] : ['-R', info.path];
  await execFn('/usr/bin/open', args, { timeout: 5000 });
  return { ok: true, path: info.path, directory: info.directory };
}

export async function locateRequested(req = {}, opts = {}) {
  const candidates = [];
  if (typeof req.uri === 'string') candidates.push(req.uri);
  if (typeof req.path === 'string') candidates.push(req.path);
  if (Array.isArray(req.paths)) {
    for (let i = 0; i < req.paths.length && candidates.length < 8; i++) {
      if (typeof req.paths[i] === 'string') candidates.push(req.paths[i]);
    }
  }
  let lastError = null;
  for (let i = 0; i < candidates.length && i < 8; i++) {
    try {
      const info = inspectLocalPath(candidates[i], opts);
      if (!info.exists) {
        lastError = new Error('文件不存在');
        continue;
      }
      return info;
    } catch (err) {
      lastError = err;
    }
  }
  const artifact = req.artifact && typeof req.artifact === 'object' ? req.artifact : null;
  if (artifact) {
    try {
      const file = resolveArtifactFile(artifact.cascadeId, artifact.name, opts);
      return inspectLocalPath(file, opts);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('未找到可定位的本地文件');
}

export async function revealRequested(req = {}, opts = {}) {
  const info = await locateRequested(req, opts);
  return openInFinder(info, opts);
}
