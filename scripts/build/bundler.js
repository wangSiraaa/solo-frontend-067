'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { transform } = require('./dce');

const REQUIRE_RE = /require\(\s*['"]([^'"]+)['"]\s*\)/g;

// 零依赖 CommonJS 风格打包器：
//  - 静态遍历 require 依赖图
//  - 角色构建守卫：public 角色的依赖图一旦触及 internal/ 立即抛错（构建期硬边界）
//  - 逐模块套用常量折叠 + 死代码消除
//  - 输出浏览器可直接执行的单文件 bundle（内置极简 require 运行时）
function bundle(entryAbs, role, rootDir, options = {}) {
  const modules = new Map(); // id -> { code, deps }
  const order = [];
  const allowInternal = options.allowInternal === true;

  function idOf(abs) {
    return path.relative(rootDir, abs).split(path.sep).join('/');
  }

  function resolve(spec, fromAbs) {
    if (!spec.startsWith('.')) {
      throw new Error(`仅支持相对路径 require，发现裸模块说明: ${spec}（来自 ${idOf(fromAbs)}）`);
    }
    const base = path.resolve(path.dirname(fromAbs), spec);
    const candidates = [base, `${base}.js`, path.join(base, 'index.js')];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
    throw new Error(`无法解析 require('${spec}')，来自 ${idOf(fromAbs)}`);
  }

  function visit(abs, importerId) {
    const id = idOf(abs);
    // —— 构建图守卫：公众角色绝不允许把 internal 模块拉进依赖图 ——
    // 仅 legacy 反面教材构建可显式豁免（用于证明运行时藏按钮必然漏字）。
    if (role === 'public' && !allowInternal && id.split('/').includes('internal')) {
      throw new Error(
        `构建守卫拦截：公众包依赖图禁止包含内部模块 ${id}` +
        (importerId ? `（引用方 ${importerId}）` : '')
      );
    }
    if (modules.has(id)) return;
    const raw = fs.readFileSync(abs, 'utf8');
    const code = transform(raw, role);
    const deps = [];
    let m;
    REQUIRE_RE.lastIndex = 0;
    while ((m = REQUIRE_RE.exec(raw)) !== null) {
      const depAbs = resolve(m[1], abs);
      deps.push({ spec: m[1], id: idOf(depAbs), abs: depAbs });
    }
    modules.set(id, { code, deps });
    order.push(id);
    for (const dep of deps) visit(dep.abs, id);
  }

  visit(entryAbs, null);

  // 重写每个模块里的 require 路径为模块 id
  const serialized = order.map((id) => {
    const mod = modules.get(id);
    let code = mod.code;
    for (const dep of mod.deps) {
      code = code.split(`require('${dep.spec}')`).join(`require(${JSON.stringify(dep.id)})`);
      code = code.split(`require("${dep.spec}")`).join(`require(${JSON.stringify(dep.id)})`);
    }
    return `${JSON.stringify(id)}: function (exports, module, require) {\n${code}\n}`;
  });

  const entryId = idOf(entryAbs);
  return `/* 由 scripts/build/bundler.js 现编生成，禁止提交仓库 */
(function () {
  var __modules = {
${serialized.join(',\n')}
  };
  var __cache = {};
  function __require(id) {
    if (__cache[id]) return __cache[id].exports;
    var module = { exports: {} };
    __cache[id] = module;
    var factory = __modules[id];
    if (!factory) throw new Error('未编入的模块: ' + id);
    factory(module.exports, module, __require);
    return module.exports;
  }
  __require(${JSON.stringify(entryId)});
})();
`;
}

module.exports = { bundle };
