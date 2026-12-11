'use strict';

// 只增不改的上架凭证存储：凭证一经签发永久锁定，任何重签/覆盖尝试都被拒绝。
function createCredentialStore() {
  const records = [];
  const index = new Map();

  return {
    put(record) {
      if (index.has(record.datasetId)) {
        const existing = index.get(record.datasetId);
        const err = new Error(`凭证已锁定，禁止改写：${record.datasetId}`);
        err.code = 'CREDENTIAL_LOCKED';
        err.existing = existing;
        throw err;
      }
      const frozen = Object.freeze({ ...record });
      records.push(frozen);
      index.set(record.datasetId, frozen);
      return frozen;
    },
    get(datasetId) {
      return index.has(datasetId) ? index.get(datasetId) : null;
    },
    list() {
      return records.map((r) => ({ ...r }));
    },
    get size() {
      return records.length;
    }
  };
}

module.exports = { createCredentialStore };
