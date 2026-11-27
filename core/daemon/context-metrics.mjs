/**
 * 上下文用量：只读 Antigravity 会话库的最后一条 gen_metadata。
 * ctx = in + cacheWrite + cacheRead；上限优先取记录内的 maxCtx。
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseGenMetadataRow } from './protobuf.mjs';

export const CONTEXT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DEFAULT_FALLBACK_CONTEXT_LIMIT = 512000;

export function computeContextPct(ctx, limit) {
  const used = Number(ctx);
  const total = Number(limit);
  if (!Number.isFinite(used) || !Number.isFinite(total) || used <= 0 || total <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((used / total) * 100)));
}

export function classifyContextLevel(pct) {
  if (pct === null || pct === undefined || pct === '') return 'unknown';
  const p = Number(pct);
  if (!Number.isFinite(p)) return 'unknown';
  if (p >= 95) return 'crit';
  if (p >= 80) return 'warn';
  return 'ok';
}

function contextPercent(tokens, limit) {
  const used = Number(tokens);
  const total = Number(limit);
  if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) return null;
  return Number(((Math.max(0, used) / total) * 100).toFixed(1));
}

export function normalizeContextCategories(rawCategories, usedTokens, limit) {
  const source = Array.isArray(rawCategories) ? rawCategories : [];
  const categories = [];
  for (const raw of source) {
    const tokens = Math.max(0, Math.round(Number(raw?.tokens) || 0));
    if (tokens <= 0) continue;
    const label = String(raw?.label || '').trim();
    const key = String(raw?.key || '').trim() || `group-${categories.length}`;
    categories.push({ key, label, tokens });
  }
  if (categories.length === 0) {
    const total = Math.max(0, Math.round(Number(usedTokens) || 0));
    return total > 0
      ? [{ key: 'input', label: 'Input context', tokens: total, percent: contextPercent(total, limit) }]
      : [];
  }

  const rawTotal = categories.reduce((sum, category) => sum + category.tokens, 0);
  const target = Math.max(0, Math.round(Number(usedTokens) || 0)) || rawTotal;
  const shares = categories.map((category) => (category.tokens / rawTotal) * target);
  const counts = shares.map(Math.floor);
  const remainder = Math.max(0, target - counts.reduce((sum, count) => sum + count, 0));
  const order = shares
    .map((share, index) => ({ index, fraction: share - counts[index] }))
    .sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; i < remainder; i++) counts[order[i % order.length].index] += 1;

  return categories.map((category, index) => ({
    key: category.key,
    label: category.label,
    tokens: counts[index],
    percent: contextPercent(counts[index], limit)
  }));
}

function readCompactionCount(db) {
  try {
    const columns = db.prepare('PRAGMA table_info(steps)').all().map((column) => String(column.name));
    if (!columns.includes('step_type')) return 0;
    const where = columns.includes('status') ? ' WHERE step_type = 23 AND status = 3' : ' WHERE step_type = 23';
    const row = db.prepare(`SELECT COUNT(*) AS count FROM steps${where}`).get();
    return Math.max(0, Math.round(Number(row?.count) || 0));
  } catch {
    return 0;
  }
}

export function getConversationDbSignature(dbPath) {
  try {
    const st = fs.statSync(dbPath, { throwIfNoEntry: false });
    if (!st || !st.isFile()) return null;
    const wal = fs.statSync(`${dbPath}-wal`, { throwIfNoEntry: false });
    const walSig = wal ? `${wal.mtimeMs}:${wal.size}` : '0:0';
    return `${st.mtimeMs}:${st.size}|${walSig}`;
  } catch {
    return null;
  }
}

export function getConversationDbPath(conversationsDir, cid) {
  if (!conversationsDir || !CONTEXT_UUID_RE.test(String(cid || '').trim())) return null;
  return path.join(conversationsDir, `${String(cid).trim()}.db`);
}

function getConversationActivityMs(dbPath) {
  try {
    const st = fs.statSync(dbPath, { throwIfNoEntry: false });
    if (!st || !st.isFile()) return 0;
    const wal = fs.statSync(`${dbPath}-wal`, { throwIfNoEntry: false });
    return Math.max(st.mtimeMs, wal ? wal.mtimeMs : 0);
  } catch {
    return 0;
  }
}

export function findLatestConversation(conversationsDir, { maxAgeMs = 10 * 60 * 1000, nowMs = Date.now() } = {}) {
  try {
    if (!conversationsDir || !fs.existsSync(conversationsDir)) return null;
    let best = null;
    for (const name of fs.readdirSync(conversationsDir)) {
      if (!name.endsWith('.db')) continue;
      const cid = name.slice(0, -3);
      if (!CONTEXT_UUID_RE.test(cid)) continue;
      const dbPath = path.join(conversationsDir, name);
      const st = fs.statSync(dbPath, { throwIfNoEntry: false });
      if (!st || !st.isFile()) continue;
      const activityMs = getConversationActivityMs(dbPath) || st.mtimeMs;
      if (!best || activityMs > best.mtimeMs) best = { cid, mtimeMs: activityMs, dbPath };
    }
    if (!best) return null;
    if (Number.isFinite(maxAgeMs) && maxAgeMs >= 0 && nowMs - best.mtimeMs > maxAgeMs) return null;
    return best;
  } catch {
    return null;
  }
}

export function createContextMetricsReader({ getDatabaseSync, getConfig } = {}) {
  const cache = new Map();
  const MAX_CACHE = 30;

  function remember(dbPath, sig, payload) {
    if (cache.has(dbPath)) cache.delete(dbPath);
    cache.set(dbPath, { sig, payload });
    if (cache.size > MAX_CACHE) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    return payload;
  }

  function readContextUsage(cid, conversationsDir, options = {}) {
    const dbPath = getConversationDbPath(conversationsDir, cid);
    if (!dbPath) return null;

    const sig = options.rawDbSig || getConversationDbSignature(dbPath);
    if (!sig) return null;

    const cfg = (typeof getConfig === 'function' ? getConfig() : null) || {};
    const manualLimit = Number(cfg.contextLimit) > 0 ? Math.round(Number(cfg.contextLimit)) : 0;
    const fallbackLimit =
      Number(cfg.fallbackContextLimit) > 0
        ? Math.round(Number(cfg.fallbackContextLimit))
        : DEFAULT_FALLBACK_CONTEXT_LIMIT;
    const cacheSig = `${sig}|lim:${manualLimit}:${fallbackLimit}`;
    const cached = cache.get(dbPath);
    if (cached && cached.sig === cacheSig) return cached.payload;

    const DatabaseSync = typeof getDatabaseSync === 'function' ? getDatabaseSync() : null;
    if (typeof DatabaseSync !== 'function') return null;

    let db = null;
    try {
      db = new DatabaseSync(dbPath, { readOnly: true, timeout: 200 });
      const row = db.prepare('SELECT idx, data, size FROM gen_metadata ORDER BY idx DESC LIMIT 1').get();
      if (!row) {
        return remember(dbPath, cacheSig, {
          cid: String(cid),
          hasData: false,
          ctx: 0,
          usedTokens: 0,
          limit: 0,
          pct: 0,
          pctExact: null,
          level: 'unknown',
          model: '',
          hasUsage: false,
          hasBreakdown: false,
          categories: [],
          inputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          freeTokens: 0,
          freePercent: null,
          compactions: 0,
          tps: 0,
          streamTps: 0,
          e2eTps: 0,
          ttft: 0,
          outTok: 0,
          streamDur: 0,
          totDur: 0,
          updatedAt: Date.now(),
          source: 'conversation-db'
        });
      }

      const parsed = parseGenMetadataRow(row);
      const limit = manualLimit > 0 ? manualLimit : parsed.maxCtx > 0 ? parsed.maxCtx : fallbackLimit;
      const pct = computeContextPct(parsed.ctx, limit);
      const pctExact = contextPercent(parsed.ctx, limit);
      const categories = normalizeContextCategories(parsed.categories, parsed.ctx, limit);
      const freeTokens = limit > 0 ? Math.max(0, limit - parsed.ctx) : 0;
      const freePercent = contextPercent(freeTokens, limit);
      const compactions = readCompactionCount(db);
      const activityMs = getConversationActivityMs(dbPath);
      const streamTps = parsed.stream >= 0.12 ? parsed.outTok / parsed.stream : 0;
      const e2eTps = parsed.totDur > 0 ? parsed.outTok / parsed.totDur : 0;
      const displayTps = streamTps > 0 && streamTps <= 3000 ? streamTps : e2eTps;
      const payload = {
        cid: String(cid),
        hasData: pct !== null,
        hasUsage: parsed.ctx > 0,
        hasBreakdown: parsed.categories.length > 0,
        ctx: parsed.ctx,
        usedTokens: parsed.usedTokens,
        limit,
        pct: pct === null ? 0 : pct,
        pctExact,
        level: classifyContextLevel(pct),
        model: parsed.modelName || '',
        categories,
        inputTokens: parsed.inputTokens,
        cacheReadTokens: parsed.cacheReadTokens,
        cacheWriteTokens: parsed.cacheWriteTokens,
        freeTokens,
        freePercent,
        compactions,
        tps: Number(displayTps.toFixed(1)),
        streamTps: Number(streamTps.toFixed(1)),
        e2eTps: Number(e2eTps.toFixed(1)),
        ttft: Number((Number(parsed.ttft) || 0).toFixed(2)),
        outTok: parsed.outTok,
        streamDur: Number((Number(parsed.stream) || 0).toFixed(2)),
        totDur: Number((Number(parsed.totDur) || 0).toFixed(2)),
        usageSource: manualLimit > 0 ? 'manual-limit' : parsed.maxCtx > 0 ? 'record-max-ctx' : 'fallback-limit',
        updatedAt: activityMs > 0 ? Math.round(activityMs) : Date.now(),
        source: 'conversation-db'
      };
      return remember(dbPath, cacheSig, payload);
    } catch {
      return cached ? cached.payload : null;
    } finally {
      try {
        db?.close();
      } catch {}
    }
  }

  return {
    readContextUsage,
    findLatestConversation: (conversationsDir, options) =>
      findLatestConversation(conversationsDir, options),
    clear: () => cache.clear()
  };
}
