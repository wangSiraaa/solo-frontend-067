'use strict';

// 最小浏览器环境垫片：只实现公众/内部 bundle 实际用到的 DOM 面，
// 供 vm 沙箱内执行 bundle，测量“加载完毕堆增”。不引入任何第三方依赖。
function createBrowserShim() {
  const elements = new Map();

  function makeElement(id) {
    return {
      id,
      innerHTML: '',
      children: [],
      addEventListener() {},
      querySelectorAll() { return []; }
    };
  }

  const documentShim = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, makeElement(id));
      return elements.get(id);
    },
    createElement(tag) {
      return makeElement(`anon-${tag}-${elements.size}`);
    },
    addEventListener() {}
  };

  const windowShim = {};
  return { window: windowShim, document: documentShim, console };
}

module.exports = { createBrowserShim };
