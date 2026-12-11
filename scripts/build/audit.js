'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { allSensitiveStrings } = require('../../src/internal/sentinels');
const { DIST, LEGACY_DIST } = require('./build');

// 额外禁止的中文审批标识（即便重构了字面量常量也不允许出现在公众字节里）
const EXTRA_FORBIDDEN = ['审批'];

function listFiles(dir) {
  const out = [];
  (function walk(rel) {
    const abs = path.join(dir, rel);
    if (!fs.existsSync(abs)) return;
    for (const name of fs.readdirSync(abs)) {
      const childRel = rel ? path.join(rel, name) : name;
      const childAbs = path.join(abs, name);
      if (fs.statSync(childAbs).isDirectory()) walk(childRel);
      else out.push(childRel);
    }
  })('');
  return out;
}

function scanTree(dir, needles) {
  const hits = [];
  for (const rel of listFiles(dir)) {
    const bytes = fs.readFileSync(path.join(dir, rel));
    const text = bytes.toString('utf8');
    for (const needle of needles) {
      let idx = text.indexOf(needle);
      while (idx !== -1) {
        hits.push({ file: rel.split(path.sep).join('/'), needle, offset: idx });
        idx = text.indexOf(needle, idx + needle.length);
      }
    }
  }
  return hits;
}

// 公众字节树必须零漏字
function auditPublicTree() {
  const dir = path.join(DIST, 'public');
  const needles = [...allSensitiveStrings(), ...EXTRA_FORBIDDEN];
  const hits = scanTree(dir, needles);
  return {
    pass: hits.length === 0,
    target: 'dist/public',
    needleCount: needles.length,
    hits
  };
}

// 内部版须完好：四类敏感串一组不缺地保留在审批台产物中
function auditInternalTree() {
  const dir = path.join(DIST, 'internal');
  const needles = allSensitiveStrings();
  const hits = scanTree(dir, needles);
  const present = new Set(hits.map((h) => h.needle));
  const missing = needles.filter((n) => !present.has(n));
  return {
    pass: missing.length === 0,
    target: 'dist/internal',
    needleCount: needles.length,
    presentCount: present.size,
    missing
  };
}

// 反面教材：运行时藏按钮的产物应当被坐实含四类敏感串
function auditLegacyTree() {
  const dir = LEGACY_DIST;
  const needles = allSensitiveStrings();
  const hits = scanTree(dir, needles);
  const present = new Set(hits.map((h) => h.needle));
  return {
    pass: present.size === needles.length, // 期望全部漏出，漏不出说明演示失效
    target: 'dist-legacy',
    leakedCount: present.size,
    needleCount: needles.length,
    sampleHits: hits.slice(0, 8)
  };
}

function runAudit() {
  const publicResult = auditPublicTree();
  const internalResult = auditInternalTree();
  const legacyResult = auditLegacyTree();
  const ok = publicResult.pass && internalResult.pass && legacyResult.pass;
  return { ok, public: publicResult, internal: internalResult, legacy: legacyResult };
}

if (require.main === module) {
  const report = runAudit();
  process.stdout.write(`[audit] 公众字节树（${report.public.target}）：`);
  process.stdout.write(
    report.public.pass
      ? `零漏字（扫描 ${report.public.needleCount} 个敏感串，命中 0）\n`
      : `不合格，漏字 ${report.public.hits.length} 处\n`
  );
  for (const h of report.public.hits.slice(0, 12)) {
    process.stdout.write(`    ✗ ${h.file} @${h.offset} 含「${h.needle}」\n`);
  }
  process.stdout.write(`[audit] 内部审批台（${report.internal.target}）：`);
  process.stdout.write(
    report.internal.pass
      ? `完好（${report.internal.presentCount}/${report.internal.needleCount} 类敏感串齐备）\n`
      : `缺失 ${report.internal.missing.join(', ')}\n`
  );
  process.stdout.write(`[audit] 反面教材（${report.legacy.target}）：`);
  process.stdout.write(
    `坐实运行时藏按钮漏出 ${report.legacy.leakedCount}/${report.legacy.needleCount} 个敏感串\n`
  );
  process.exit(report.ok ? 0 : 1);
}

module.exports = { runAudit, scanTree, listFiles };
