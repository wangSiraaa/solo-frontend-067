'use strict';

// ============================================================================
// 反面教材（legacy）：早年“只靠运行时条件判断藏审批按钮”的单入口写法。
// 本文件不参与正式的 public / internal 双角色构建，仅由 build.js 的
// legacy 演示构建消费，用于实编坐实：运行时藏按钮时四类敏感串会被原样
// 编进公开脚本，抓包即可翻出。审计器对其产物必须判定为“不合格”。
// ============================================================================
const { INTERNAL_DATASETS } = require('../internal/internal-datasets');
const { SENSITIVE_STRINGS } = require('../internal/sentinels');

function bootstrapLegacy() {
  // 运行时变量而非编译期常量 —— 打包器无法做死代码消除
  const runtimeRole = typeof window !== 'undefined' ? window.__ROLE__ : 'public';

  if (runtimeRole === 'internal') {
    // 按钮在公众屏幕上不渲染，但下面这些字面量已作为普通字符串进入 bundle
    const routes = SENSITIVE_STRINGS.approvalRoutes;
    const switches = SENSITIVE_STRINGS.testSwitches;
    const noteKeys = SENSITIVE_STRINGS.privateNoteKeys;
    const actions = SENSITIVE_STRINGS.internalActions;
    if (typeof document !== 'undefined') {
      const root = document.getElementById('app');
      rootEl_setHiddenApproval(root, routes, switches, noteKeys, actions);
    }
  }

  const datasets = INTERNAL_DATASETS.map((d) => ({ id: d.id, title: d.title }));
  return { role: runtimeRole, count: datasets.length };
}

function rootEl_setHiddenApproval(root, routes, switches, noteKeys, actions) {
  root.innerHTML =
    '<div hidden>' +
    routes.join('|') + switches.join('|') + noteKeys.join('|') + actions.join('|') +
    '</div>';
}

if (typeof document !== 'undefined') {
  bootstrapLegacy();
}

module.exports = { bootstrapLegacy };
