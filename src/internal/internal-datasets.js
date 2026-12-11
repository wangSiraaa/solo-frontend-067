'use strict';

// 内部侧完整数据集：在公众公开字段之上叠加核准态与私有备注字段。
// 仅被 src/internal/* 与 src/legacy/* 引用；构建图守卫阻止其进入公众图。
const { PUBLIC_DATASETS } = require('../shared/public-datasets');

// 确定性伪随机（与公开侧同种子规则），仅用于内部备忘抽样率
function seeded(seed) {
  let x = seed * 9301 + 49297;
  return () => {
    x = (x * 9301 + 49297) % 233280;
    return x / 233280;
  };
}

const INTERNAL_DATASETS = Object.freeze(PUBLIC_DATASETS.map((pub, i) => ({
  ...pub,
  // 内部核准状态
  desensitizationLocked: i % 7 === 3,        // 周期抽查中：脱敏验收锁未放
  publishWindowOpen: i % 11 !== 5,           // 部分数据集处于发布窗关闭期
  // 私有备注字段（键名登记在 src/internal/sentinels.js，受审计器监控）
  _private_review_note: `内部审批备注：待核验来源批次 #${i + 1}`,
  _internal_remark: `复核人备忘：抽样比对率 ${(seeded(i + 1)() * 5 + 1).toFixed(2)}%`
})));

module.exports = { INTERNAL_DATASETS };
