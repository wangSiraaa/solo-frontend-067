'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { DIST } = require('../scripts/build/build');
const { buildLocked } = require('./helpers/build-lock');
const { createIssuer } = require('../src/approval/issuer');
const { createGates } = require('../src/approval/gates');
const { createCredentialStore } = require('../src/approval/credential-store');
const { INTERNAL_DATASETS } = require('../src/internal/internal-datasets');

// 所有构建经互斥锁串行；v1 清单在构建完成后读取
const buildDone = buildLocked({ version: '2026.12.10' });
let manifestV1;

// 选两个“天然合规”的邻集（脱敏已过且发布窗开启）
const readySets = INTERNAL_DATASETS.filter(
  (d) => !d.desensitizationLocked && d.publishWindowOpen
);
const lockedSet = INTERNAL_DATASETS.find((d) => d.desensitizationLocked);
const closedSet = INTERNAL_DATASETS.find(
  (d) => !d.publishWindowOpen && !d.desensitizationLocked
);

function readPublicManifest() {
  return JSON.parse(fs.readFileSync(path.join(DIST, 'public', 'manifest.json'), 'utf8'));
}

function issueRequest(issuer, datasetId, manifest = manifestV1) {
  return issuer.issue({
    datasetId,
    publicManifest: manifest,
    expectedFingerprint: manifestV1.fingerprint,
    expectedVersion: manifestV1.version
  });
}

test('签发：合规数据集凭当前公众包指纹与版本号成功上架', async () => {
  await buildDone;
  manifestV1 = readPublicManifest();
  const issuer = createIssuer();
  const r = issueRequest(issuer, readySets[0].id);
  assert.equal(r.ok, true, () => JSON.stringify(r));
  assert.equal(r.credential.publicFingerprint, manifestV1.fingerprint);
  assert.equal(r.credential.publicVersion, '2026.12.10');
  assert.ok(r.credential.signature.length === 64);
});

test('指纹更新：公众包升级换版本即换新指纹，旧指纹请求被退回', async () => {
  await buildDone;
  await buildLocked({ version: '2026.12.11' });
  const manifestV2 = readPublicManifest();
  assert.notEqual(manifestV2.fingerprint, manifestV1.fingerprint, '升级后指纹必须变化');

  const issuer = createIssuer();
  // 消费滞后：仍拿着 v1 旧指纹来请求，而期望已更新为 v2
  const stale = issuer.issue({
    datasetId: readySets[1].id,
    publicManifest: manifestV1,
    expectedFingerprint: manifestV2.fingerprint,
    expectedVersion: manifestV2.version
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.reason, 'STALE_PUBLIC_FINGERPRINT');

  // 换用 v2 当前指纹后放行
  const fresh = issuer.issue({
    datasetId: readySets[1].id,
    publicManifest: manifestV2,
    expectedFingerprint: manifestV2.fingerprint,
    expectedVersion: manifestV2.version
  });
  assert.equal(fresh.ok, true);
  assert.equal(fresh.credential.publicFingerprint, manifestV2.fingerprint);

  // 恢复 v1 产物，避免影响后续测试对初始清单的假设
  await buildLocked({ version: '2026.12.10' });
  manifestV1 = readPublicManifest();
});

test('脱敏未过：脱敏验收锁未放立即退回，且不产生凭证', async () => {
  await buildDone;
  const issuer = createIssuer();
  const r = issueRequest(issuer, lockedSet.id);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'DESENSITIZATION_LOCKED');
  assert.equal(issuer.store.size, 0);
});

test('发布窗关闭：窗口关闭立即退回，开窗邻集照常发布、互不影响', async () => {
  await buildDone;
  const issuer = createIssuer();
  const closed = issueRequest(issuer, closedSet.id);
  assert.equal(closed.ok, false);
  assert.equal(closed.reason, 'PUBLISH_WINDOW_CLOSED');

  const neighbor = issueRequest(issuer, readySets[2].id);
  assert.equal(neighbor.ok, true, '邻集开窗且已脱敏，应照常发布');
  assert.equal(issuer.store.size, 1);
});

test('闸门独立：对单个数据集临时放锁开窗，只影响该集不波及其它', async () => {
  await buildDone;
  const overrides = new Map([
    [lockedSet.id, { desensitizationLocked: false, publishWindowOpen: true }]
  ]);
  const issuer = createIssuer({ gates: createGates(INTERNAL_DATASETS, overrides) });
  const unlocked = issueRequest(issuer, lockedSet.id);
  assert.equal(unlocked.ok, true);
  // 另一个原本锁着的数据集仍然被拦
  const anotherLocked = INTERNAL_DATASETS.find(
    (d) => d.desensitizationLocked && d.id !== lockedSet.id
  );
  const stillLocked = issueRequest(issuer, anotherLocked.id);
  assert.equal(stillLocked.reason, 'DESENSITIZATION_LOCKED');
});

test('旧上架凭证永久不改：重复签发被拒，凭证对象冻结且内容逐字节不变', async () => {
  await buildDone;
  const store = createCredentialStore();
  const issuer = createIssuer({ store });
  const first = issueRequest(issuer, readySets[3].id);
  assert.equal(first.ok, true);
  const snapshot = JSON.stringify(first.credential);

  const second = issueRequest(issuer, readySets[3].id);
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'CREDENTIAL_LOCKED');

  // 凭证对象冻结，外部无法篡改
  assert.throws(() => {
    first.credential.publicFingerprint = 'tampered';
  }, TypeError);
  assert.equal(JSON.stringify(store.get(readySets[3].id)), snapshot);
  assert.equal(store.size, 1);
});

test('非 public manifest（内部包冒充）一律拒绝', async () => {
  await buildDone;
  const issuer = createIssuer();
  const internalManifest = JSON.parse(
    fs.readFileSync(path.join(DIST, 'internal', 'manifest.json'), 'utf8')
  );
  const r = issuer.issue({
    datasetId: readySets[4].id,
    publicManifest: internalManifest,
    expectedFingerprint: manifestV1.fingerprint,
    expectedVersion: manifestV1.version
  });
  assert.equal(r.reason, 'INVALID_PUBLIC_MANIFEST');
});

test('版本号不一致单独拦截', async () => {
  await buildDone;
  const issuer = createIssuer();
  const r = issuer.issue({
    datasetId: readySets[5].id,
    publicManifest: { ...manifestV1, version: '1999.01.01' },
    expectedFingerprint: manifestV1.fingerprint,
    expectedVersion: manifestV1.version
  });
  assert.equal(r.reason, 'VERSION_MISMATCH');
});
