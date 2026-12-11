'use strict';

// 公众版入口：只依赖共享公开模块，依赖图中没有任何 internal/ 节点。
const { renderCatalog } = require('../shared/app-core');
const { VERSION, NAME } = require('../shared/version');

function bootstrapPublic() {
  const root = typeof document !== 'undefined' ? document.getElementById('app') : null;
  if (root) renderCatalog(root, VERSION);
  if (typeof window !== 'undefined') {
    window.__PUBLIC_APP__ = { name: NAME, version: VERSION, role: 'public' };
  }
  return { name: NAME, version: VERSION, role: 'public' };
}

if (typeof document !== 'undefined') {
  bootstrapPublic();
}

module.exports = { bootstrapPublic };
