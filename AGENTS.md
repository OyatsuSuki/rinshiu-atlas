# RINSHIU Atlas (`atlas.rinshiu.com`)

五语（`zh` / `en` / `de` / `fr` / `ja`）开放学术文献目录。Astro 7、TypeScript、原生 CSS、YAML + Zod，静态部署在 Cloudflare Workers Static Assets，`worker/` 处理免登录投稿与在线人数。

## 验证

```bash
pnpm build          # 类型检查与构建
pnpm test           # 单元测试
pnpm test:browser   # 端到端测试，先 build
```

改动版面时在 1440、1280、820、390、360 宽度、四种天色和德法两种长文案下看一遍。

## 契约

- **视觉**：颜色与字体和 `../rinshiu.com/src/styles/base.css` 保持一致，设计说明见该仓库的 `docs/design-system.md`。天空里的星星就是目录本身，大小等于收录数量（`src/lib/star-chart.ts`），不加装饰性的星。
- **路由**：中文无前缀，其余语言用 `/en/`、`/de/`、`/fr/`、`/ja/`。路径与查询参数（`q`、`kind`、`cap`、`lang`、`access`、`subject`、`sort`、`view`）已被分享出去，不要改名。
- **文案**：`src/lib/i18n.ts` 每条五语同一行。条目的 `summary` / `notes` 可只写一种语言，按 `locale → en → zh → 首个可用值` 回退。
- **数据**：`data/items/<id>.yaml` 一项一文件。已分配的 `catalogNo` 永久唯一、不回收，社区 PR 可以省略。预留的 `community-channel` 默认不出现在任何结果和计数里。
- **投稿**：`/api/submit` 经 Turnstile 和 Durable Object 限流后，以站长账号在公开仓库开 Issue。访客写的内容一律放进代码块，避免借站长之名发链接、图片或 @ 他人。不收集邮箱。
- 天色键 `rinshiu:sky` 与主站同名，两站分别存储。跨站链接只携带读者选过的 `#sky=<mode>`，目标页激活后保存并清理片段。
- 预渲染只面向站内和 `https://rinshiu.com/*`，在线人数与投稿验证等副作用须等待 `src/scripts/activated.ts`。每页保留一个 `#horizon`，标题与截图的跨文档配对由页头内联的 `src/lib/carry.ts` 负责。
- 与主站往来的飞行由 `src/lib/crossing.ts` 衔接：`deepStar` 规定每颗星在深空里的位置，主站有同名文件和同样的函数，须同时改动。

## 高风险操作边界

以下操作须由用户明确指令触发：

1. **生产部署与云端资源**：执行 `pnpm deploy` / `wrangler deploy`，或调整 Cloudflare 域名路由、Durable Object 迁移与 Turnstile 站点配置。
2. **生产密钥注入**：`TURNSTILE_SECRET_KEY`、`GITHUB_ISSUES_TOKEN`、`IP_HASH_SALT` 仅通过 `wrangler secret put` 配置，不在代码、日志或回复中暴露密钥值。
