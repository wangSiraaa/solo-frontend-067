// 内部敏感字面量总清单（仅被 internal/* 与反面教材 legacy/* 引用）。
// 审计器直接消费本文件，因此新增敏感串只需在此登记，审计自动收紧。
// 分四类，对应验收要求的“四类敏感串”：
//   1 内部审批覆盖路径   2 跳过校验的测试开关
//   3 私有备注字段名     4 内部审批动作/标识
const SENSITIVE_STRINGS = Object.freeze({
  approvalRoutes: [
    '/__internal__/approval/override',
    '/__internal__/approval/publish'
  ],
  testSwitches: [
    '__SKIP_VALIDATION__',
    'TEST_BYPASS_REVIEW'
  ],
  privateNoteKeys: [
    '_private_review_note',
    '_internal_remark'
  ],
  internalActions: [
    'admin:override-publish',
    'admin:force-approve',
    '审批'
  ]
});

// 供审计器遍历的扁平清单
function allSensitiveStrings() {
  return Object.values(SENSITIVE_STRINGS).flat();
}

module.exports = { SENSITIVE_STRINGS, allSensitiveStrings };
