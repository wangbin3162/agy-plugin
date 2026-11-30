/**
 * 页面功能的纯函数。daemon 拼包时包进 __agyLib，测试直接导入。
 * 任务清单和产出物文件名的判断都在这里，不碰 DOM。
 */

const PATH_KEYS = [
  'path',
  'filePath',
  'absolutePath',
  'localPath',
  'artifactPath',
  'uri',
  'fileUri',
  'source',
  'sourcePath',
  'copyablePath',
  'documentPath',
  'outputPath',
  'savedPath',
  'href'
];

const NESTED_KEYS = ['artifact', 'file', 'document', 'node', 'item', 'action', 'plugin', 'metadata', 'props'];

export function parseActiveCascadeId(pathname) {
  const value = String(pathname || '');
  const convo = value.match(/^\/c\/([^/?#]+)/);
  if (convo) return safeCascadeId(decodeURIComponent(convo[1]));
  const battle = value.match(/^\/battle\/([^/?#]+)/);
  if (battle) return safeCascadeId(decodeURIComponent(battle[1]));
  const fork = value.match(/^\/forked\/[^/?#]+\/([^/?#]+)/);
  if (fork) return safeCascadeId(decodeURIComponent(fork[1]));
  return '';
}

export function safeCascadeId(raw) {
  const id = String(raw || '').trim();
  return /^[A-Za-z0-9-]{8,80}$/.test(id) ? id : '';
}

export function parseChecklist(markdown) {
  const lines = String(markdown || '').split('\n');
  const matches = [];
  for (let i = 0; i < lines.length; i++) {
    const found = lines[i].match(/^(\s*)[-*+]\s+\[([ xX/\-])\]\s+(.+)/);
    if (!found) continue;
    const mark = found[2];
    matches.push({
      depth: found[1].length,
      status: /x/i.test(mark) ? 'done' : /[/\-]/.test(mark) ? 'active' : 'pending',
      title: found[3].replace(/\*\*|`/g, '').trim()
    });
  }
  return matches
    .filter((item, index) => !matches[index + 1] || matches[index + 1].depth <= item.depth)
    .map(({ title, status }) => ({ title, status }))
    .filter((item) => item.title);
}

export function classifyRetry(raw) {
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (/429|rate limit|too many requests|quota|限流|配额/i.test(text)) return '限流或配额不足';
  if (/timeout|timed out|超时/i.test(text)) return '请求超时';
  if (/\b503\b|\b502\b|\b504\b|unavailable|overloaded|繁忙/i.test(text)) return '上游服务繁忙';
  if (/unexpected eof|\beof\b|connection reset|网络连接中断/i.test(text)) return '网络连接中断';
  return '';
}

export function looksLikeLocalPath(raw) {
  const text = String(raw || '').trim();
  if (!text || text.length > 1024) return false;
  if (/[\u0000-\u001f\u007f]/.test(text)) return false;
  if (/^(?:\\\\|\/\/)/.test(text)) return false;
  if (/^file:\/\//i.test(text)) return true;
  if (text.startsWith('/')) return true;
  if (/^[a-zA-Z]:[\\/]/.test(text)) return true;
  return false;
}

export function artifactFileName(raw) {
  const text = String(raw || '').trim();
  if (!text || text.length > 180) return '';
  if (text.startsWith('.')) return '';
  if (/[\u0000-\u001f/\\]/.test(text)) return '';
  if (!/^[^/\\]+\.[A-Za-z0-9]{1,12}$/.test(text)) return '';
  return text;
}

export function collectPathCandidates(value, depth = 0, out = [], seen = null) {
  const guard = seen || new Set();
  if (value == null || depth > 5) return out;
  if (typeof value === 'string') {
    if (looksLikeLocalPath(value)) out.push(value.trim());
    return out;
  }
  if (typeof value !== 'object') return out;
  if (guard.has(value)) return out;
  guard.add(value);
  if (Array.isArray(value)) {
    const limit = Math.min(value.length, 6);
    for (let i = 0; i < limit; i++) collectPathCandidates(value[i], depth + 1, out, guard);
    return out;
  }
  for (let i = 0; i < PATH_KEYS.length; i++) {
    const key = PATH_KEYS[i];
    if (typeof value[key] === 'string') collectPathCandidates(value[key], depth + 1, out, guard);
  }
  for (let i = 0; i < NESTED_KEYS.length; i++) {
    const key = NESTED_KEYS[i];
    if (value[key] && typeof value[key] === 'object') collectPathCandidates(value[key], depth + 1, out, guard);
  }
  return out;
}

export function uniqueStrings(list) {
  const out = [];
  const seen = new Set();
  const source = Array.isArray(list) ? list : [];
  for (let i = 0; i < source.length; i++) {
    const item = source[i];
    if (typeof item !== 'string' || !item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}
