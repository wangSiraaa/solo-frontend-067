'use strict';

// 内部审批台：完整保留审批台、覆盖路径、测试开关与私有备注字段。
// 仅由 src/internal/main.js 引用；构建图守卫确保公众包永远无法拉入本模块。
const { INTERNAL_DATASETS } = require('./internal-datasets');
const { SENSITIVE_STRINGS } = require('./sentinels');

const { approvalRoutes, testSwitches, privateNoteKeys, internalActions } = SENSITIVE_STRINGS;

// 审批台路由表（内部包内可调用的覆盖/签发路径）
const APPROVAL_ROUTES = Object.freeze({
  override: approvalRoutes[0],
  publish: approvalRoutes[1]
});

// 跳过校验的测试开关（仅内部联调环境允许置位）
const TEST_SWITCHES = Object.freeze({
  skipValidation: testSwitches[0],
  bypassReview: testSwitches[1]
});

// 私有备注字段名
const PRIVATE_NOTE_KEYS = Object.freeze([...privateNoteKeys]);

function internalActionList() {
  return [...internalActions];
}

function buildApprovalRows() {
  return INTERNAL_DATASETS.map((d) => ({
    id: d.id,
    title: d.title,
    desensitizationLocked: d.desensitizationLocked,
    publishWindowOpen: d.publishWindowOpen,
    privateNote: d[PRIVATE_NOTE_KEYS[0]],
    internalRemark: d[PRIVATE_NOTE_KEYS[1]]
  }));
}

function renderApprovalConsole(rootEl, version) {
  const rows = buildApprovalRows();
  const trs = rows.map((r) => `
    <tr>
      <td>${r.id}</td>
      <td>${r.title}</td>
      <td>${r.desensitizationLocked ? '脱敏锁未放' : '已脱敏'}</td>
      <td>${r.publishWindowOpen ? '发布窗开启' : '发布窗关闭'}</td>
      <td class="note">${r.privateNote}</td>
      <td class="note">${r.internalRemark}</td>
      <td><button data-action="${internalActions[0]}" data-id="${r.id}">审批覆盖</button></td>
    </tr>`).join('');

  rootEl.innerHTML = `
    <section class="hero internal">
      <h1>开放数据集上架核准台</h1>
      <p class="version">内部版本 ${version} · 待核准数据集 ${rows.length} 套</p>
      <p class="routes">覆盖路径 ${APPROVAL_ROUTES.override} ｜ 签发路径 ${APPROVAL_ROUTES.publish}</p>
      <p class="switches">测试开关 ${TEST_SWITCHES.skipValidation} / ${TEST_SWITCHES.bypassReview}</p>
    </section>
    <table class="approval-table">
      <thead><tr><th>编号</th><th>数据集</th><th>脱敏验收锁</th><th>发布窗口</th><th>私有备注</th><th>内部备忘</th><th>操作</th></tr></thead>
      <tbody>${trs}</tbody>
    </table>`;
}

module.exports = {
  APPROVAL_ROUTES,
  TEST_SWITCHES,
  PRIVATE_NOTE_KEYS,
  internalActionList,
  buildApprovalRows,
  renderApprovalConsole
};
