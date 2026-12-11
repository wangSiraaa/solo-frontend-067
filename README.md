# 政务数据开放目录 · 双角色分角色编译打包

一套源码树同时服务**公众**与**内部审批员**，通过编译期隔离产出两份互不污染的静态产物。
公众产物的全部字节（脚本/样式/网页）经审计保证**零**内部审批路由、测试开关常量与私有备注键名；
内部审批版完整保留上架核准台。所有产物均从干净源码现编，**编译输出严禁入仓**（见 `.gitignore`）。

## 快速开始

```bash
npm run all      # 现编双角色产物 -> 字节级三关审计 -> 21 项全量测试
npm run build    # 仅构建：dist/public、dist/internal、dist-legacy
npm run audit    # 仅审计（公众零漏字 / 内部完好 / 反面教材坐实漏出）
npm test         # 全量测试（串行执行，避免并发构建互踩）
npm run serve:public     # 公众产物静态服务 http://127.0.0.1:8080
npm run serve:internal   # 内部审批台静态服务
```

零第三方依赖，仅需 Node.js ≥ 20。

## 目录结构

```
src/
  public/                 公众入口与页面模板（依赖图只允许 public/ + shared/）
  internal/               内部审批台、敏感字面量清单、内部数据集
  shared/                 双角色共享代码与公众侧干净数据源（六十套数据集）
  legacy/                 反面教材：运行时藏按钮的老单入口（不参与正式构建）
  approval/               上架签发台：闸门、只增不改凭证存储、签发编排
scripts/build/
  dce.js                  常量折叠 + 死代码消除（注释剥离/常量内联/三元折叠/空函数清理/孤儿导出修剪）
  bundler.js              零依赖打包器：依赖图遍历 + 构建图守卫 + 浏览器 require 运行时
  build.js                双角色现编、确定性 SHA-256 指纹、manifest
  audit.js                字节级产物审计
tests/                    node:test 三关测试（构建审计 / 上架核准 / 性能指标）
```

## 隔离路线：纵深三层，不靠单一手段

1. **物理独立入口 + 构建图守卫**。`src/public` 与 `src/internal` 各自入口；打包器静态遍历
   `require` 依赖图，公众角色一旦解析到 `internal/` 模块立即抛错终止构建
   （测试 `构建图守卫` 固化该行为）。数据集也物理拆模块：`shared/public-datasets.js`
   的对象字面量中根本不存在私有键，私有字段只存在于 `internal/internal-datasets.js`。
2. **编译期常量折叠 + 死代码消除**。角色占位符 `'__BUILD_ROLE__'` 在编译期替换为字面量，
   角色比较折叠为 `true/false`，三元表达式与恒假 `if` 分支整段消除，空壳函数与孤儿导出修剪。
   共享模块里的内部字面量在公众产物中不以任何字节形式存在。
3. **字节级产物审计**。审计器直接消费 `src/internal/sentinels.js` 的四类敏感串清单，
   对 `dist/public` 全文件逐字节 `indexOf` 扫描，命中即判失败；对 `dist/internal`
   反向核验四类敏感串一组不缺。

### 四类敏感串（登记于 `src/internal/sentinels.js`）

| 类别 | 内容 |
| --- | --- |
| 内部审批覆盖路径 | `/__internal__/approval/override`、`/__internal__/approval/publish` |
| 跳过校验的测试开关 | `__SKIP_VALIDATION__`、`TEST_BYPASS_REVIEW` |
| 私有备注字段名 | `_private_review_note`、`_internal_remark` |
| 内部审批动作/标识 | `admin:override-publish`、`admin:force-approve`、`审批` |

新增敏感串只需在该文件登记，审计自动收紧。

## 三关审计如何被坐实

- **关一（反面教材）**：`dist-legacy` 用早年"运行时条件判断藏按钮"的单入口现编，
  审计证实全部 9 个敏感串原样躺在公开脚本里——证明仅靠运行时隐藏必然漏字。
- **关二（新构建产物）**：公众字节树 10 个敏感串（含额外中文标识）命中 0；
  内部审批台 9/9 齐备、六十行核准数据完整。
- **关三（上架签发台）**：见下。

## 上架签发台（`src/approval/issuer.js`）

签发台只消费**公众包 manifest 的 version + fingerprint**，独立查询两道闸门：

- 同一数据集随公众包升级换新指纹；请求携带旧指纹（消费滞后）→ `STALE_PUBLIC_FINGERPRINT` 退回；
- 脱敏验收锁未放 → `DESENSITIZATION_LOCKED` 立即退回；
- 发布窗关闭 → `PUBLISH_WINDOW_CLOSED` 立即退回；已脱敏且开窗的**邻集照常发布**，互不影响；
- 凭证存储只增不改，重复签发 → `CREDENTIAL_LOCKED`，旧凭证对象 `Object.freeze` 永久锁定；
- 内部包 manifest 冒充公众包 → `INVALID_PUBLIC_MANIFEST`。

## 性能红线（实测，见 `tests/performance.test.js`）

| 指标 | 红线 | 本机实测 |
| --- | --- | --- |
| 公众首屏静态产物总量 | ≤ 118 KiB | 约 5.9 KiB |
| 双角色编译耗时 | ≤ 500 ms | 约 20–30 ms |
| 公众 bundle 加载完毕堆增 | ≤ 10 MiB | < 1 MiB |

## 产物不入库

`dist/`、`dist-legacy/`、`dist-test/`、`.tmp-build/` 全部在 `.gitignore` 中；
`git add --dry-run` 验证无任何产物可被暂存。仓库只含干净源码、构建器与测试。
