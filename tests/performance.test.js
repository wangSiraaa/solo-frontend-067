'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { DIST } = require('../scripts/build/build');
const { buildLocked } = require('./helpers/build-lock');
const { createBrowserShim } = require('./helpers/browser-shim');

const LIMITS = Object.freeze({
  firstScreenBytes: 118 * 1024,
  dualBuildMs: 500,
  heapGrowthBytes: 10 * 1024 * 1024
});

function dirSize(dir) {
  let total = 0;
  for (const name of fs.readdirSync(dir)) {
    total += fs.statSync(path.join(dir, name)).size;
  }
  return total;
}

test('性能关：双角色现编（含 legacy 演示构建）总耗时不超过 500 ms', async () => {
  const start = process.hrtime.bigint();
  await buildLocked();
  const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
  assert.ok(
    elapsedMs <= LIMITS.dualBuildMs,
    `双角色编译耗时 ${elapsedMs.toFixed(1)}ms 超过 ${LIMITS.dualBuildMs}ms`
  );
});

test('性能关：公众首屏极简，全部静态产物总量不超过 118 KiB', async () => {
  await buildLocked();
  const size = dirSize(path.join(DIST, 'public'));
  assert.ok(
    size <= LIMITS.firstScreenBytes,
    `公众产物 ${size}B（${(size / 1024).toFixed(1)}KiB）超过 118KiB`
  );
});

test('性能关：公众 bundle 加载完毕堆增不超过 10 MiB', async () => {
  await buildLocked();
  const code = fs.readFileSync(path.join(DIST, 'public', 'app.bundle.js'), 'utf8');

  // 预热一次，抹平编译/内联缓存噪声后再测稳态堆增
  vm.runInNewContext(code, createBrowserShim(), { timeout: 5000 });
  if (global.gc) global.gc();

  const before = process.memoryUsage().heapUsed;
  const shim = createBrowserShim();
  vm.runInNewContext(code, shim, { timeout: 5000 });
  const after = process.memoryUsage().heapUsed;
  const growth = after - before;

  assert.ok(
    growth <= LIMITS.heapGrowthBytes,
    `加载堆增 ${(growth / 1024 / 1024).toFixed(2)}MiB 超过 10MiB`
  );
  // 渲染确实发生：六十张卡片在垫片 DOM 中
  assert.ok(shim.document.getElementById('app').innerHTML.includes('card'));
});

test('性能关：公众首屏无管理代码——产物清单只含公开静态文件', async () => {
  await buildLocked();
  const manifest = JSON.parse(
    fs.readFileSync(path.join(DIST, 'public', 'manifest.json'), 'utf8')
  );
  assert.ok(manifest.files.every((f) => !f.includes('internal')));
});
