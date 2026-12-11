'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { DIST, LEGACY_DIST } = require('../scripts/build/build');
const { runAudit } = require('../scripts/build/audit');
const { allSensitiveStrings } = require('../src/internal/sentinels');
const { createBrowserShim } = require('./helpers/browser-shim');
const { buildLocked } = require('./helpers/build-lock');

// 测试文件并行执行，所有构建走互斥锁，避免并发清空 dist 互相覆盖
const ready = buildLocked();

test('构建：从干净源码现编双角色产物与反面教材，各文件齐备', async () => {
  await ready;
  for (const role of ['public', 'internal']) {
    for (const name of ['index.html', 'styles.css', 'app.bundle.js', 'manifest.json']) {
      assert.ok(fs.existsSync(path.join(DIST, role, name)), `${role}/${name} 应存在`);
    }
  }
  assert.ok(fs.existsSync(path.join(LEGACY_DIST, 'legacy.bundle.js')));
});

test('构建图守卫：公众入口静态拉入 internal 模块时构建必须被拦截', async () => {
  await ready;
  const { bundle } = require('../scripts/build/bundler');
  const SRC = path.resolve(__dirname, '..', 'src');
  assert.throws(
    () => bundle(path.join(SRC, 'legacy', 'runtime-flag-entry.js'), 'public', SRC),
    /构建守卫拦截/
  );
});

test('常量折叠：公众 bundle 中角色比较已折叠为字面量且死分支被整段消除', async () => {
  await ready;
  const code = fs.readFileSync(path.join(DIST, 'public', 'app.bundle.js'), 'utf8');
  assert.ok(!code.includes('__BUILD_ROLE__'), '角色占位符必须已被替换');
  assert.ok(!code.includes("'internal'"), '内部角色字面量不应残留');
  assert.ok(!/internal/i.test(code), '公众 bundle 任何字节都不应出现 internal 符号');
  assert.ok(!code.includes('isInternalBuild'), '折叠后内部判断函数应被删除');
  assert.ok(!code.includes('renderInternalFooter'), '空壳内部函数也应被删除');
});

test('审计关一·坐实：运行时藏按钮的老写法把四类敏感串原样编进公开包', async () => {
  await ready;
  const legacy = fs.readFileSync(path.join(LEGACY_DIST, 'legacy.bundle.js'), 'utf8');
  const leaked = allSensitiveStrings().filter((s) => legacy.includes(s));
  assert.equal(leaked.length, allSensitiveStrings().length, '反面教材应漏出全部敏感串');
});

test('审计关二·公众字节树：脚本/样式/网页零漏字', async () => {
  await ready;
  const report = runAudit();
  assert.equal(report.public.hits.length, 0, () =>
    JSON.stringify(report.public.hits, null, 2)
  );
  assert.ok(report.public.pass);
});

test('审计关二·内部审批台：四类敏感串一组不缺，审批台完好', async () => {
  await ready;
  const report = runAudit();
  assert.ok(report.internal.pass, () => `缺失：${report.internal.missing.join(',')}`);
  const html = fs.readFileSync(path.join(DIST, 'internal', 'index.html'), 'utf8');
  assert.ok(html.includes('上架核准台'));
});

test('审计关二·反面教材产物被审计器判为“漏出”而非放行', async () => {
  await ready;
  const report = runAudit();
  assert.equal(report.legacy.leakedCount, report.legacy.needleCount);
});

test('公众 bundle 在沙箱中可现跑：渲染六十套公开数据集且无管理痕迹', async () => {
  await ready;
  const code = fs.readFileSync(path.join(DIST, 'public', 'app.bundle.js'), 'utf8');
  const shim = createBrowserShim();
  vm.runInNewContext(code, { ...shim, setTimeout, clearTimeout }, { timeout: 5000 });
  const app = shim.document.getElementById('app');
  assert.ok(app.innerHTML.includes('政务数据开放目录'));
  const cardCount = (app.innerHTML.match(/<article class="card">/g) || []).length;
  assert.equal(cardCount, 60);
  assert.equal(shim.window.__PUBLIC_APP__.role, 'public');
  for (const s of allSensitiveStrings()) assert.ok(!app.innerHTML.includes(s));
});

test('内部 bundle 在沙箱中可现跑：审批台渲染六十行且含私有备注', async () => {
  await ready;
  const code = fs.readFileSync(path.join(DIST, 'internal', 'app.bundle.js'), 'utf8');
  const shim = createBrowserShim();
  vm.runInNewContext(code, { ...shim, setTimeout, clearTimeout }, { timeout: 5000 });
  const app = shim.document.getElementById('app');
  const tbody = app.innerHTML.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
  const rows = (tbody.match(/<tr>/g) || []).length;
  assert.equal(rows, 60);
  assert.ok(!app.innerHTML.includes('_private_review_note'), '渲染的是备注值而非键名变量');
  assert.ok(app.innerHTML.includes('内部审批备注'));
  assert.equal(shim.window.__INTERNAL_APP__.sensitiveLiterals, allSensitiveStrings().length);
});
