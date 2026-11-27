/**
 * 上下文用量计算：用临时 sqlite 库验证 protobuf → ctx / limit / pct。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  computeContextPct,
  classifyContextLevel,
  createContextMetricsReader,
  getConversationDbSignature,
  findLatestConversation
} from '../core/daemon/context-metrics.mjs';

const CID = '2f5a4161-b1c6-4d45-9bac-de752dbd4f1b';

function varint(n) {
  const out = [];
  let v = Number(n);
  while (v > 127) {
    out.push((v & 127) | 128);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return Buffer.from(out);
}

function fieldVarint(fn, value) {
  return Buffer.concat([varint((fn << 3) | 0), varint(value)]);
}

function fieldBytes(fn, bytes) {
  return Buffer.concat([varint((fn << 3) | 2), varint(bytes.length), bytes]);
}

function encodeCategory(label, tokens, children = []) {
  return Buffer.concat([
    fieldBytes(1, Buffer.from(label, 'utf8')),
    fieldVarint(4, tokens),
    ...children.map((child) =>
      fieldBytes(
        5,
        Buffer.concat([fieldBytes(1, Buffer.from(child.label, 'utf8')), fieldVarint(3, child.tokens)])
      )
    )
  ]);
}

function encodeBreakdown(categories) {
  return Buffer.concat(categories.map((category) => fieldBytes(1, encodeCategory(category.label, category.tokens, category.children))));
}

function encodeGenMetadata({
  inTok,
  outTok = 0,
  cacheWrite = 0,
  cacheRead = 0,
  maxCtx,
  usedTokens = 0,
  categories = [],
  model = 'Gemini 4 Neon (High)'
}) {
  const usage = Buffer.concat([
    fieldVarint(2, inTok),
    fieldVarint(3, outTok),
    fieldVarint(4, cacheWrite),
    fieldVarint(5, cacheRead)
  ]);
  const ctxParts = [fieldVarint(4, maxCtx)];
  if (usedTokens > 0) ctxParts.unshift(fieldVarint(1, usedTokens));
  if (categories.length > 0) ctxParts.push(fieldBytes(3, encodeBreakdown(categories)));
  const ctxMeta = Buffer.concat(ctxParts);
  const chatStart = fieldBytes(10, ctxMeta);
  const chat = Buffer.concat([
    fieldBytes(4, usage),
    fieldBytes(9, chatStart),
    fieldBytes(21, Buffer.from(model, 'utf8'))
  ]);
  return fieldBytes(1, chat);
}

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-ctx-'));
  const dbPath = path.join(dir, `${CID}.db`);
  const db = new DatabaseSync(dbPath);
  db.exec('CREATE TABLE gen_metadata (idx integer, data blob, size integer NOT NULL DEFAULT 0, PRIMARY KEY (idx))');
  db.exec('CREATE TABLE steps (idx integer, step_type integer, status integer, PRIMARY KEY (idx))');
  const insert = db.prepare('INSERT INTO gen_metadata (idx, data, size) VALUES (?, ?, ?)');
  const first = encodeGenMetadata({ inTok: 1000, cacheRead: 100, maxCtx: 512000 });
  const latest = encodeGenMetadata({
    inTok: 2617,
    cacheRead: 273473,
    maxCtx: 512000,
    usedTokens: 276090,
    categories: [
      { label: 'Chat Messages', tokens: 200000 },
      { label: 'Tools', tokens: 50000 },
      { label: 'Skills', tokens: 6090 }
    ]
  });
  insert.run(1, first, first.length);
  insert.run(2, latest, latest.length);
  const insertStep = db.prepare('INSERT INTO steps (idx, step_type, status) VALUES (?, ?, ?)');
  insertStep.run(1, 23, 3);
  insertStep.run(2, 23, 3);
  insertStep.run(3, 23, 1);
  db.close();
  return { dir, dbPath };
}

test('computeContextPct clamps and rejects empty data', () => {
  assert.equal(computeContextPct(276090, 512000), 54);
  assert.equal(computeContextPct(0, 512000), null);
  assert.equal(computeContextPct(100, 0), null);
  assert.equal(computeContextPct(600, 500), 100);
  assert.equal(computeContextPct('x', 500), null);
});

test('classifyContextLevel uses 80% / 95% thresholds', () => {
  assert.equal(classifyContextLevel(54), 'ok');
  assert.equal(classifyContextLevel(79), 'ok');
  assert.equal(classifyContextLevel(80), 'warn');
  assert.equal(classifyContextLevel(94), 'warn');
  assert.equal(classifyContextLevel(95), 'crit');
  assert.equal(classifyContextLevel(null), 'unknown');
});

test('reader computes pct from the latest gen_metadata row', () => {
  const { dir } = makeDb();
  const reader = createContextMetricsReader({
    getDatabaseSync: () => DatabaseSync,
    getConfig: () => ({ contextLimit: 0, fallbackContextLimit: 512000 })
  });
  const payload = reader.readContextUsage(CID, dir);
  assert.equal(payload.hasData, true);
  assert.equal(payload.ctx, 276090);
  assert.equal(payload.limit, 512000);
  assert.equal(payload.pct, 54);
  assert.equal(payload.level, 'ok');
  assert.equal(payload.model, 'Gemini 4 Neon (High)');
  assert.equal(payload.usageSource, 'record-max-ctx');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('reader exposes breakdown, cache split and compaction count', () => {
  const { dir } = makeDb();
  const reader = createContextMetricsReader({
    getDatabaseSync: () => DatabaseSync,
    getConfig: () => ({ contextLimit: 0, fallbackContextLimit: 512000 })
  });
  const payload = reader.readContextUsage(CID, dir);
  assert.equal(payload.hasUsage, true);
  assert.equal(payload.hasBreakdown, true);
  assert.equal(payload.inputTokens, 2617);
  assert.equal(payload.cacheReadTokens, 273473);
  assert.equal(payload.cacheWriteTokens, 0);
  assert.equal(payload.compactions, 2);
  assert.equal(payload.pctExact, 53.9);
  assert.equal(payload.freeTokens, 235910);
  assert.deepEqual(
    payload.categories.map((category) => category.key),
    ['chat-messages', 'tools', 'skills']
  );
  assert.equal(
    payload.categories.reduce((sum, category) => sum + category.tokens, 0),
    payload.ctx
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test('manual context limit overrides maxCtx', () => {
  const { dir } = makeDb();
  const reader = createContextMetricsReader({
    getDatabaseSync: () => DatabaseSync,
    getConfig: () => ({ contextLimit: 1000000, fallbackContextLimit: 512000 })
  });
  const payload = reader.readContextUsage(CID, dir);
  assert.equal(payload.limit, 1000000);
  assert.equal(payload.pct, 28);
  assert.equal(payload.usageSource, 'manual-limit');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('changing the context limit invalidates cached usage', () => {
  const { dir } = makeDb();
  const cfg = { contextLimit: 0, fallbackContextLimit: 512000 };
  const reader = createContextMetricsReader({
    getDatabaseSync: () => DatabaseSync,
    getConfig: () => cfg
  });
  assert.equal(reader.readContextUsage(CID, dir).pct, 54);
  cfg.contextLimit = 1000000;
  const updated = reader.readContextUsage(CID, dir);
  assert.equal(updated.limit, 1000000);
  assert.equal(updated.pct, 28);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('missing conversation or invalid cid returns null', () => {
  const reader = createContextMetricsReader({
    getDatabaseSync: () => DatabaseSync,
    getConfig: () => ({})
  });
  assert.equal(reader.readContextUsage('not-a-uuid', os.tmpdir()), null);
  assert.equal(reader.readContextUsage(CID, os.tmpdir()), null);
});

test('db signature changes when a newer row is appended', () => {
  const { dir, dbPath } = makeDb();
  const reader = createContextMetricsReader({
    getDatabaseSync: () => DatabaseSync,
    getConfig: () => ({})
  });
  const before = reader.readContextUsage(CID, dir);
  assert.equal(before.pct, 54);

  const db = new DatabaseSync(dbPath);
  const next = encodeGenMetadata({ inTok: 490000, cacheRead: 1000, maxCtx: 512000 });
  db.prepare('INSERT INTO gen_metadata (idx, data, size) VALUES (?, ?, ?)').run(3, next, next.length);
  db.close();

  assert.ok(getConversationDbSignature(dbPath));
  const after = reader.readContextUsage(CID, dir);
  assert.equal(after.pct, 96);
  assert.equal(after.level, 'crit');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('findLatestConversation picks the newest uuid database', () => {
  const { dir } = makeDb();
  const latest = findLatestConversation(dir, { maxAgeMs: -1 });
  assert.equal(latest.cid, CID);
  fs.rmSync(dir, { recursive: true, force: true });
});
