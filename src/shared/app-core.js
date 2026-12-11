'use strict';

// 双角色共享核心。源码中存在角色分支，但角色在编译期即为字面量：
// 公众构建里恒假分支被 dce.js 整段删除，内部敏感串不会以任何字节形式残留。
const { PUBLIC_DATASETS } = require('./public-datasets');

function renderCatalog(rootEl, version) {
  const datasets = PUBLIC_DATASETS;
  const cards = datasets.map((d) => `
    <article class="card">
      <h3>${d.title}</h3>
      <p class="meta">${d.category} · ${d.format} · ${d.updateCycle}更新 · ${d.recordCount} 条</p>
      <p class="desc">${d.publicDescription}</p>
      <a class="download" href="/catalog/${d.slug}" data-id="${d.id}">获取开放数据</a>
    </article>`).join('');

  rootEl.innerHTML = `
    <section class="hero">
      <h1>政务数据开放目录</h1>
      <p class="version">公开版本 ${version} · 共 ${datasets.length} 套开放数据集</p>
    </section>
    <section class="grid">${cards}</section>`;
}

// 折叠前：return '__BUILD_ROLE__' === 'internal' ? {内部字面量} : null
// 公众构建：条件折叠为 false -> return null -> 空函数清理整段删除
// 内部构建：条件折叠为 true  -> 保留内部字面量与审批台数据
function renderInternalFooter() {
  return '__BUILD_ROLE__' === 'internal'
    ? {
        route: '/__internal__/approval/override',
        switch: '__SKIP_VALIDATION__',
        noteKey: '_private_review_note',
        action: 'admin:override-publish'
      }
    : null;
}

module.exports = { renderCatalog, renderInternalFooter, isInternalBuild };
