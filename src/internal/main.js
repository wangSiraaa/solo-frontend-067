'use strict';

// 内部版入口：完整审批台。
const { renderApprovalConsole } = require('./approval-console');
const { SENSITIVE_STRINGS, allSensitiveStrings } = require('./sentinels');
const { VERSION, NAME } = require('../shared/version');

function bootstrapInternal() {
  const root = typeof document !== 'undefined' ? document.getElementById('app') : null;
  if (root) renderApprovalConsole(root, VERSION);
  if (typeof window !== 'undefined') {
    window.__INTERNAL_APP__ = {
      name: NAME,
      version: VERSION,
      role: 'internal',
      sensitiveLiterals: allSensitiveStrings().length
    };
  }
  return { name: NAME, version: VERSION, role: 'internal', groups: Object.keys(SENSITIVE_STRINGS) };
}

if (typeof document !== 'undefined') {
  bootstrapInternal();
}

module.exports = { bootstrapInternal };
