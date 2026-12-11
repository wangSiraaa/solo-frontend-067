'use strict';

// 一键：从干净源码现编双角色产物 -> 字节级三关审计 -> 全量测试
const { spawnSync } = require('node:child_process');
const path = require('node:path');

function run(label, args) {
  process.stdout.write(`\n=== ${label} ===\n`);
  const r = spawnSync(process.execPath, args, {
    cwd: path.resolve(__dirname),
    stdio: 'inherit'
  });
  if (r.status !== 0) process.exit(r.status || 1);
}

run('1/2 从干净源码现编双角色静态产物', [path.join('scripts', 'build', 'build.js')]);
run('2/2 字节级产物审计', [path.join('scripts', 'build', 'audit.js')]);
run('全量测试（审计三关 + 上架核准 + 性能指标）', ['--expose-gc', '--test', '--test-concurrency=1', 'tests/']);
process.stdout.write('\n全部通过。产物仅位于 dist/ 与 dist-legacy/，已被 .gitignore 排除。\n');
