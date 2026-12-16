# RINSHIU Atlas (`atlas.rinshiu.com`)

`rinshiu-atlas` 是挂载在独立子域名 `atlas.rinshiu.com` 上的五语（`zh` / `en` / `de` / `fr` / `ja`）开放学术文献路标站，与 `../rinshiu.com` 共享精密光学实验室 × 瑞士印刷版式视觉体系。技术栈为 Astro 7、TypeScript、Tailwind CSS v4、YAML + Zod、Vitest，由 Cloudflare Workers Static Assets 承接静态资源，并以轻量 Worker 接口（`worker/index.ts`）处理免登录投稿与报错。

## 验证命令

提交或交付前执行全套校验：

```bash
pnpm check   # Astro 与 Worker 双 tsconfig 类型检查
pnpm test    # Vitest 单元测试（视觉守卫、五语对等、Schema、种子数据、筛选引擎、开放导出、Worker）
pnpm build   # 生产构建（输出到 dist/，含五语路由、/catalog.json、/llms.txt 与 /search-index.json）
```

涉及界面或布局改动时，在桌面端（`1440×900`、`1280×800`）与移动端（`390×844`、`360×740`）以及 `daylight` / `midnight` 双色板下核对零水平溢出、触控热区 `≥ 44px` 且德/法长标题完整换行无截断。

## 核心契约

- **视觉母题与守卫**：以「测绘印版 × 书志目录」立调，保留首页大字标、数据驱动的馆藏分布尺（`CollectionRuler`）、永久编目号（`001`–`054`）、默认五列 Index Ledger 与可选两栏卡片视图。坚持 `0px` 锐角、`1px` 细线、88/9/3 用色比例、零 `backdrop-filter` 与零霓虹发光（由 `tests/swiss-tokens.test.ts` 守卫）。
- **五语路由与回退**：中文使用无前缀根路径（`/`、`/item/<id>/`、`/topic/<slug>/`、`/submit/`、`/about/`），英/德/法/日分别使用 `/en/`、`/de/`、`/fr/`、`/ja/`。`src/lib/i18n.ts` 与 `data/taxonomy.yaml` 保持 100% 五语对等；卡片 `summary` / `notes` 允许单语录入并按 `locale → en → zh → 首个可用值` 回退。
- **数据与编目号规则**：`data/items/<id>.yaml` 一项目一文件；已分配的 `catalogNo` 永久唯一不可回收，社区 PR 预览允许省略（渲染为 `---`）。预留的 `community-channel` 档位默认在结果、检索、计数与分布尺中完全隔离，V1 未启用时不显示任何痕迹。
- **无隐私投稿边界**：`/api/submit` 经 Turnstile 校验与可选 KV 限流后直接创建公开仓库的 GitHub Issue，前端表单与 Worker 接口均不收集、不透传个人邮箱。

## 高风险操作边界

以下操作须由用户明确指令触发：

1. **生产部署与云端资源**：执行 `pnpm deploy` / `wrangler deploy`，或调整 Cloudflare 域名路由、KV 命名空间与 Turnstile 站点配置。
2. **生产密钥注入**：`TURNSTILE_SECRET_KEY`、`GITHUB_ISSUES_TOKEN`、`IP_HASH_SALT` 仅通过 `wrangler secret put` 配置，不在代码、日志或回复中暴露密钥值。
