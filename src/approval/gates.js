'use strict';

// 独立闸门：脱敏验收锁与发布窗口。与签发逻辑解耦，可单独注入测试状态。
// 规则：
//   - 脱敏锁未放（locked）       -> 立即退回 DESENSITIZATION_LOCKED
//   - 发布窗关闭（window closed）-> 立即退回 PUBLISH_WINDOW_CLOSED
//   - 两关均过                   -> 放行
// 邻集互不影响：闸门只判断被请求的那一套数据集。

const { INTERNAL_DATASETS } = require('../internal/internal-datasets');

// 默认状态直接取自干净源码中的六十套数据集
function defaultGateState(datasets = INTERNAL_DATASETS) {
  const map = new Map();
  for (const d of datasets) {
    map.set(d.id, {
      desensitizationLocked: d.desensitizationLocked,
      publishWindowOpen: d.publishWindowOpen
    });
  }
  return map;
}

function createGates(datasets, overrides = new Map()) {
  const state = defaultGateState(datasets);
  for (const [id, patch] of overrides) {
    state.set(id, { ...state.get(id), ...patch });
  }
  return {
    inspect(datasetId) {
      const s = state.get(datasetId);
      if (!s) return { pass: false, reason: 'DATASET_NOT_FOUND' };
      if (s.desensitizationLocked) return { pass: false, reason: 'DESENSITIZATION_LOCKED' };
      if (!s.publishWindowOpen) return { pass: false, reason: 'PUBLISH_WINDOW_CLOSED' };
      return { pass: true, reason: null };
    },
    snapshot(datasetId) {
      return state.has(datasetId) ? { ...state.get(datasetId) } : null;
    }
  };
}

module.exports = { createGates, defaultGateState };
