'use strict';

const crypto = require('node:crypto');
const { INTERNAL_DATASETS } = require('../internal/internal-datasets');
const { createGates } = require('./gates');
const { createCredentialStore } = require('./credential-store');

// 数据集上架签发台。
// 消费对象：公众包 manifest 的 version + fingerprint（不接触内部包）。
// 闸门：脱敏验收锁、发布窗口（独立模块，邻集互不干扰）。
// 凭证：只增不改，旧上架凭证永久锁定。
function createIssuer(options = {}) {
  const gates = options.gates || createGates(INTERNAL_DATASETS, options.gateOverrides);
  const store = options.store || createCredentialStore();
  const datasetsById = new Map(INTERNAL_DATASETS.map((d) => [d.id, d]));

  function sign(payload) {
    return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  function issue(request) {
    const { datasetId, publicManifest, expectedFingerprint, expectedVersion } = request;
    const dataset = datasetsById.get(datasetId);
    if (!dataset) {
      return { ok: false, reason: 'DATASET_NOT_FOUND', datasetId };
    }

    // —— 第一关：公众包指纹与版本号必须与当前编译产物一致 ——
    if (!publicManifest || publicManifest.role !== 'public') {
      return { ok: false, reason: 'INVALID_PUBLIC_MANIFEST', datasetId };
    }
    if (publicManifest.fingerprint !== expectedFingerprint) {
      // 消费滞后：请求带来的是旧公众包指纹
      return {
        ok: false,
        reason: 'STALE_PUBLIC_FINGERPRINT',
        datasetId,
        supplied: publicManifest.fingerprint,
        expected: expectedFingerprint
      };
    }
    if (publicManifest.version !== expectedVersion) {
      return {
        ok: false,
        reason: 'VERSION_MISMATCH',
        datasetId,
        supplied: publicManifest.version,
        expected: expectedVersion
      };
    }

    // —— 第二/三关：脱敏验收锁、发布窗口（独立闸门，只看本数据集）——
    const gate = gates.inspect(datasetId);
    if (!gate.pass) {
      return { ok: false, reason: gate.reason, datasetId, gate: gates.snapshot(datasetId) };
    }

    // —— 旧凭证永久不改：已签发则直接返回锁定错误 ——
    const existing = store.get(datasetId);
    if (existing) {
      return { ok: false, reason: 'CREDENTIAL_LOCKED', datasetId, credential: existing };
    }

    const unsigned = Object.freeze({
      credentialId: `CRED-${crypto.randomBytes(6).toString('hex')}`,
      datasetId,
      datasetSlug: dataset.slug,
      publicVersion: publicManifest.version,
      publicFingerprint: publicManifest.fingerprint,
      gateSnapshot: gates.snapshot(datasetId),
      issuedAt: new Date().toISOString()
    });
    const credential = store.put({ ...unsigned, signature: sign(unsigned) });
    return { ok: true, credential };
  }

  return { issue, gates, store };
}

module.exports = { createIssuer };
