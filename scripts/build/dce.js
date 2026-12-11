'use strict';

// 编译期常量折叠 + 死代码消除（无第三方依赖的字符级实现）。
// 处理顺序：
//   1) 角色占位符替换为字面量：'__BUILD_ROLE__' -> 'public' | 'internal'
//   2) 折叠角色比较：'public' === 'internal' -> false 等
//   3) 常量函数内联：function f(){ return false; } 的调用点替换为字面量，
//      函数定义与 module.exports 中的引用一并删除
//   4) 删除恒假 if 分支整段、展开恒真分支（保留/剥离花括号），迭代至不动点
// 字符串/模板/注释内的花括号由字符串状态机跳过，避免误删。

function replaceRole(source, role) {
  return source.split("'__BUILD_ROLE__'").join(`'${role}'`);
}

function foldRoleComparisons(source) {
  // 同时覆盖 'a' === 'b' / 'a' !== 'b' 两种写法与两侧顺序
  const re = /'(public|internal)'\s*(===|!==)\s*'(public|internal)'/g;
  return source.replace(re, (match, left, op, right) => {
    const equal = left === right;
    const result = op === '===' ? equal : !equal;
    return String(result);
  });
}

// 扫描与起点开括号配对的闭括号，跳过字符串/模板/注释内的括号
function matchBrace(source, openIndex) {
  let depth = 0;
  let i = openIndex;
  let quote = null; // ' " `
  let lineComment = false;
  let blockComment = false;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (lineComment) {
      if (ch === '\n') lineComment = false;
      i += 1;
      continue;
    }
    if (blockComment) {
      if (ch === '*' && next === '/') { blockComment = false; i += 2; continue; }
      i += 1;
      continue;
    }
    if (quote) {
      if (ch === '\\') { i += 2; continue; }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') { lineComment = true; i += 2; continue; }
    if (ch === '/' && next === '*') { blockComment = true; i += 2; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; i += 1; continue; }
    if (ch === '{') depth += 1;
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  return -1;
}

function consumeBracedBlock(source, braceOpen) {
  const close = matchBrace(source, braceOpen);
  return { close, body: source.slice(braceOpen + 1, close) };
}

// 常量函数内联：仅处理无参、函数体只 return 布尔字面量的函数
function inlineConstantFunctions(source) {
  let out = source;
  const fnRe = /function\s+([A-Za-z_$][\w$]*)\s*\(\s*\)\s*\{\s*return\s+(true|false)\s*;\s*\}/g;
  let m;
  const found = [];
  while ((m = fnRe.exec(source)) !== null) {
    found.push({ name: m[1], value: m[2], block: m[0] });
  }
  for (const { name, value, block } of found) {
    // 调用点替换为字面量
    out = out.split(`${name}()`).join(value);
    // 删除函数定义
    out = out.split(block).join('');
    // 清理 module.exports 对象中的同名属性（含可能的尾逗号）
    out = out.replace(
      new RegExp(`(module\\.exports\\s*=\\s*\\{)[^}]*?\\b${name}\\b\\s*,?[^}]*?(\\})`),
      (full, head, tail) => {
        const inner = full
          .slice(head.length, full.length - tail.length)
          .replace(new RegExp(`\\b${name}\\b\\s*,?\\s*`), '')
          .replace(/,\s*$/, '')
          .trim();
        return `${head} ${inner} ${tail}`;
      }
    );
  }
  return out;
}

// 消除一轮死分支；返回新源码与本轮是否发生改动
function eliminateOnce(source) {
  const re = /if\s*\(\s*(true|false)\s*\)\s*\{/g;
  let changed = false;
  let out = '';
  let cursor = 0;
  let match;
  while ((match = re.exec(source)) !== null) {
    const condition = match[1] === 'true';
    const braceOpen = match.index + match[0].length - 1;
    const { close, body } = consumeBracedBlock(source, braceOpen);
    if (close === -1) break;
    // 紧邻的 else 分支
    let after = close + 1;
    while (/\s/.test(source[after] || '')) after += 1;
    let elseBlock = null;
    let elseEnd = after;
    if (source.startsWith('else', after) && /[^a-zA-Z0-9_$]/.test(source[after + 4] || '')) {
      let p = after + 4;
      while (/\s/.test(source[p] || '')) p += 1;
      if (source[p] === '{') {
        const r = consumeBracedBlock(source, p);
        elseBlock = r.body;
        elseEnd = r.close + 1;
      }
    }
    out += source.slice(cursor, match.index);
    if (condition) {
      // 恒真：保留分支体，剥离 if 包裹与 else
      out += body;
    } else if (elseBlock !== null) {
      // 恒假且有 else：保留 else 体
      out += elseBlock;
    }
    // 恒假无 else：整段删除（什么也不追加）
    cursor = elseBlock !== null ? elseEnd : close + 1;
    changed = true;
    re.lastIndex = cursor;
  }
  out += source.slice(cursor);
  return { source: out, changed };
}

function deadCodeEliminate(source) {
  let current = source;
  for (let guard = 0; guard < 50; guard += 1) {
    const { source: next, changed } = eliminateOnce(current);
    current = next;
    if (!changed) break;
  }
  return current;
}

// 剥除 // 行注释与 /* 块注释（保留字符串/模板内的形似内容），
// 让后续正则不被注释干扰；压缩产物本就不保留注释。
function stripComments(source) {
  let out = '';
  let i = 0;
  let quote = null;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (quote) {
      out += ch;
      if (ch === '\\') { out += next || ''; i += 2; continue; }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; out += ch; i += 1; continue; }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

// 删除无实质作用的函数：函数体为空、或仅含 return null/undefined/void 0；
// 并清掉 module.exports 里的同名引用。
function dropEmptyFunctions(source) {
  let out = source;
  const trivialBody = '(?:[\\s\\n]*(?:return\\s+(?:null|undefined|void 0)\\s*;)?[\\s\\n]*)';
  const fnRe = new RegExp(
    `function\\s+([A-Za-z_$][\\w$]*)\\s*\\([^)]*\\)\\s*\\{${trivialBody}\\}`,
    'g'
  );
  let m;
  const names = [];
  while ((m = fnRe.exec(source)) !== null) names.push(m[1]);
  for (const name of names) {
    out = out.replace(
      new RegExp(
        `function\\s+${name}\\s*\\([^)]*\\)\\s*\\{${trivialBody}\\}`,
        'g'
      ),
      ''
    );
    out = out.replace(
      new RegExp(`(module\\.exports\\s*=\\s*\\{)[^}]*?\\b${name}\\b\\s*,?[^}]*?(\\})`),
      (full, head, tail) => {
        const inner = full
          .slice(head.length, full.length - tail.length)
          .replace(new RegExp(`\\b${name}\\b\\s*,?\\s*`), '')
          .replace(/,\s*$/, '')
          .trim();
        return `${head} ${inner} ${tail}`;
      }
    );
  }
  return out;
}

// 折叠布尔字面量三元：true ? A : B -> A；false ? A : B -> B。
// A/B 支持花括号对象（用字符串状态机找配对分界），迭代至不动点。
function foldTernaries(source) {
  let current = source;
  for (let guard = 0; guard < 50; guard += 1) {
    const re = /(^|[^.\w$])(true|false)\s*\?/g;
    let m;
    let changed = false;
    let out = '';
    let cursor = 0;
    while ((m = re.exec(current)) !== null) {
      const cond = m[2] === 'true';
      const qIdx = re.lastIndex - 1;
      // 找与本三元配对的冒号（深度为 0 的 :）
      let depth = 0;
      let i = qIdx + 1;
      let colon = -1;
      let quote = null;
      while (i < current.length) {
        const ch = current[i];
        if (quote) {
          if (ch === '\\') { i += 2; continue; }
          if (ch === quote) quote = null;
          i += 1;
          continue;
        }
        if (ch === "'" || ch === '"' || ch === '`') { quote = ch; i += 1; continue; }
        if (ch === '{' || ch === '(' || ch === '[') depth += 1;
        if (ch === '}' || ch === ')' || ch === ']') depth -= 1;
        if (ch === ':' && depth === 0) { colon = i; break; }
        i += 1;
      }
      if (colon === -1) break;
      // 分支结束于语句边界（; 或 , 或函数体 } 等），取最近的 ; 或同级 }
      let end = colon + 1;
      let d2 = 0;
      quote = null;
      while (end < current.length) {
        const ch = current[end];
        if (quote) {
          if (ch === '\\') { end += 2; continue; }
          if (ch === quote) quote = null;
          end += 1;
          continue;
        }
        if (ch === "'" || ch === '"' || ch === '`') { quote = ch; end += 1; continue; }
        if (ch === '{' || ch === '(' || ch === '[') d2 += 1;
        if (ch === '}' || ch === ')' || ch === ']') {
          if (d2 === 0) break;
          d2 -= 1;
        }
        if ((ch === ';' || ch === ',') && d2 === 0) break;
        end += 1;
      }
      const branchA = current.slice(qIdx + 1, colon).trim();
      const branchB = current.slice(colon + 1, end).trim();
      const keep = cond ? branchA : branchB;
      out += current.slice(cursor, m.index) + m[1] + ' ' + keep + ' ';
      cursor = end;
      changed = true;
      re.lastIndex = end;
    }
    out += current.slice(cursor);
    current = out;
    if (!changed) break;
  }
  return current;
}

// 修剪孤儿导出：module.exports 中已无函数/变量定义对应的名字。
// 作为管线最后一道，保证删除内部函数后不留任何内部符号残迹。
function pruneOrphanExports(source) {
  const exportMatch = source.match(/module\.exports\s*=\s*\{([^}]*)\}/);
  if (!exportMatch) return source;
  const names = exportMatch[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s.split(':')[0].trim());
  const alive = names.filter((name) => {
    const defRe = new RegExp(`(function|const|let|var|class)\\s+${name}\\b`);
    return defRe.test(source);
  });
  return source.replace(
    /module\.exports\s*=\s*\{[^}]*\}/,
    alive.length ? `module.exports = { ${alive.join(', ')} }` : 'module.exports = {}'
  );
}

// 完整变换管线
function transform(source, role) {
  let out = replaceRole(source, role);
  out = foldRoleComparisons(out);
  out = stripComments(out);
  out = inlineConstantFunctions(out);
  out = foldTernaries(out);
  out = deadCodeEliminate(out);
  out = dropEmptyFunctions(out);
  out = pruneOrphanExports(out);
  return out;
}

module.exports = {
  transform,
  replaceRole,
  foldRoleComparisons,
  inlineConstantFunctions,
  foldTernaries,
  deadCodeEliminate,
  dropEmptyFunctions,
  pruneOrphanExports,
  matchBrace
};
