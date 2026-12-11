'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { bundle } = require('./bundler');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const LEGACY_DIST = path.join(ROOT, 'dist-legacy');
const PACKAGE_VERSION = require(path.join(ROOT, 'package.json')).version;

function rmrf(target) {
  if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
}

function writeFile(target, content) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

// 对产物字节树做确定性指纹：相对路径排序后逐文件取 SHA-256 再聚合
function fingerprintTree(dir) {
  const entries = [];
  (function walk(rel) {
    const abs = path.join(dir, rel);
    for (const name of fs.readdirSync(abs).sort()) {
      const childRel = rel ? path.join(rel, name) : name;
      const childAbs = path.join(abs, name);
      if (fs.statSync(childAbs).isDirectory()) walk(childRel);
      else entries.push(childRel.split(path.sep).join('/'));
    }
  })('');
  entries.sort();
  const hash = crypto.createHash('sha256');
  for (const rel of entries) {
    hash.update(rel);
    hash.update('\0');
    hash.update(fs.readFileSync(path.join(dir, rel)));
    hash.update('\n');
  }
  return { fingerprint: hash.digest('hex'), files: entries };
}

function renderTemplate(tpl, vars) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, key) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : ''
  );
}

function buildRole(role, outDir, version, buildId) {
  const entry = path.join(SRC, role, 'main.js');
  const bundleCode = bundle(entry, role, SRC);
  const html = renderTemplate(fs.readFileSync(path.join(SRC, role, 'index.html'), 'utf8'), {
    NAME: '政务数据开放目录',
    VERSION: version,
    BUILD_ID: buildId
  });
  const css = fs.readFileSync(path.join(SRC, role, 'styles.css'), 'utf8');

  writeFile(path.join(outDir, 'app.bundle.js'), bundleCode);
  writeFile(path.join(outDir, 'index.html'), html);
  writeFile(path.join(outDir, 'styles.css'), css);

  const { fingerprint, files } = fingerprintTree(outDir);
  const manifest = {
    role,
    name: '政务数据开放目录',
    version,
    buildId,
    fingerprint,
    files,
    builtAt: new Date().toISOString()
  };
  writeFile(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

// 反面教材构建：运行时藏按钮的单入口，证明敏感串原样进入公开脚本
function buildLegacy(version, buildId) {
  rmrf(LEGACY_DIST);
  const { bundle: legacyBundle } = require('./bundler');
  const code = legacyBundle(
    path.join(SRC, 'legacy', 'runtime-flag-entry.js'),
    'public',
    SRC,
    { allowInternal: true }
  );
  writeFile(path.join(LEGACY_DIST, 'legacy.bundle.js'), code);
  writeFile(
    path.join(LEGACY_DIST, 'manifest.json'),
    `${JSON.stringify({ role: 'legacy-runtime-flag', version, buildId }, null, 2)}\n`
  );
}

function buildAll(options = {}) {
  const version = options.version || PACKAGE_VERSION;
  const buildId = crypto.randomBytes(6).toString('hex');
  rmrf(DIST);
  const publicManifest = buildRole('public', path.join(DIST, 'public'), version, buildId);
  const internalManifest = buildRole('internal', path.join(DIST, 'internal'), version, buildId);
  if (options.legacy !== false) buildLegacy(version, buildId);
  return { version, buildId, public: publicManifest, internal: internalManifest };
}

if (require.main === module) {
  const result = buildAll();
  process.stdout.write(
    `[build] 双角色产物已从干净源码现编：\n` +
    `  public   dist/public   指纹 ${result.public.fingerprint.slice(0, 16)}…\n` +
    `  internal dist/internal 指纹 ${result.internal.fingerprint.slice(0, 16)}…\n` +
    `  legacy   dist-legacy   （运行时藏按钮反面教材，审计须判不合格）\n` +
    `  version  ${result.version}  buildId ${result.buildId}\n`
  );
}

module.exports = { buildAll, fingerprintTree, DIST, LEGACY_DIST };
