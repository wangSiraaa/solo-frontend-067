'use strict';

// 测试辅助：进程内构建互斥。
// node:test 并行执行各测试文件，而 buildAll 会清空 dist/，
// 用链式 Promise 锁把所有构建串行化，杜绝并发清空互相覆盖。
const { buildAll } = require('../../scripts/build/build');

let chain = Promise.resolve();

function buildLocked(options) {
  const run = chain.then(() => buildAll(options));
  // 无论成败都放行队列，避免一次失败锁死后续
  chain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

module.exports = { buildLocked };
