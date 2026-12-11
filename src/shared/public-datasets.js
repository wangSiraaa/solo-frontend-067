'use strict';

// 公众侧干净数据源：六十套开放数据集，对象字面量中只含公开字段。
// 内部私有字段物理上位于 src/internal/internal-datasets.js，
// 构建图守卫保证本模块不可能把它们带进公众包。
const CATEGORIES = [
  '市场监管', '卫生健康', '交通运输', '教育文化', '气象环境',
  '住房城建', '民生服务', '财税金融', '农业农村', '应急安全'
];

const SAMPLE_CATALOGS = [
  { slug: 'enterprise-credit', title: '企业信用信息目录' },
  { slug: 'medical-institution', title: '医疗机构名录目录' },
  { slug: 'bus-network', title: '公交线路数据目录' },
  { slug: 'school-district', title: '学区划分数据目录' },
  { slug: 'air-quality', title: '空气质量监测目录' },
  { slug: 'housing-fund', title: '公积金网点目录' }
];

const FORMATS = ['CSV', 'JSON', 'XLSX', 'GeoJSON'];
const CYCLES = ['每日', '每周', '每月', '每季', '每年'];

// 确定性伪随机，保证每次从干净源码编出的六十套数据完全一致
function seeded(seed) {
  let x = seed * 9301 + 49297;
  return () => {
    x = (x * 9301 + 49297) % 233280;
    return x / 233280;
  };
}

function buildPublicDatasets() {
  const list = [];
  for (let i = 0; i < 60; i += 1) {
    const category = CATEGORIES[i % CATEGORIES.length];
    const sample = SAMPLE_CATALOGS[i % SAMPLE_CATALOGS.length];
    const rnd = seeded(i + 1);
    list.push({
      id: `DS-${String(i + 1).padStart(3, '0')}`,
      title: `${category}${sample.title}（第${i + 1}批）`,
      category,
      slug: `${sample.slug}-${i + 1}`,
      format: FORMATS[i % FORMATS.length],
      recordCount: 1000 + Math.floor(rnd() * 99000),
      sizeKb: 64 + Math.floor(rnd() * 4096),
      updateCycle: CYCLES[i % CYCLES.length],
      openLevel: '公开',
      publicDescription: `面向社会公开的${category}类数据，字段已脱敏，可无条件下载复用。`
    });
  }
  return list;
}

const PUBLIC_DATASETS = Object.freeze(buildPublicDatasets());

module.exports = { PUBLIC_DATASETS, CATEGORIES, FORMATS, CYCLES };
