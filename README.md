# RINSHIU Atlas (`atlas.rinshiu.com`)

**RINSHIU Atlas** 是一份面向中、英、德、法、日五语读者的开放学术文献路标目录，收录正规公开的原典数字版、辞书与书信索引、开放获取（OA）图书与出版社、多语国家数字馆藏、学术百科与论文仓储。

站点与 [rinshiu.com](https://rinshiu.com/) 共用一套视觉：天空、地平线与纸。纯静态生成（Astro 7，原生 CSS），部署在 Cloudflare Workers Static Assets 上，另有一个小 Worker 接收免登录的推荐与报错。

## 特点

- **星图目录**：首页天空里的每颗星是「一种语言 × 一类资源」，大小等于收录数量。点一颗星就筛出那一类。检索时星星随结果变化，可以看出一个词的资料集中在哪些语言里。
- **五语检索**：在浏览器里完成，支持变音符归一（`Søren` / `Soren`、`Böhlau`、`daß`）和标准版缩写（`AA`、`MEGA`、`MEW`、`SKS`、`eKGWB`、`SEP`）。五个维度可以组合筛选，网址可以分享。
- **五语界面**：`/`（中文）、`/en/`、`/de/`、`/fr/`、`/ja/`。简介可以只写一种语言，缺少的语言自动回退并标出语种。
- **开放数据**：[`/catalog.json`](https://atlas.rinshiu.com/catalog.json)（CC BY 4.0）与 [`/llms.txt`](https://atlas.rinshiu.com/llms.txt)。
- **在线人数**：只数当前打开的连接，不用 Cookie，不保存 IP。两人以上同时在看时，页脚才显示。

## 本地开发与校验

```bash
pnpm install
pnpm dev           # 本地开发服务器
pnpm build         # 类型检查与静态构建（输出至 dist/）
pnpm test          # 单元测试与构建产物校验，先 build
pnpm test:browser  # 在本地 Wrangler 上跑 Chromium 端到端测试，先 build
pnpm preview       # 用本地 Wrangler 预览构建结果
pnpm check:links   # 巡检目录外链
```

图标和链接预览图由 `node scripts/build-brand-assets.mjs` 从构建结果生成。

## 手动向百度推送网址

构建后运行 `node scripts/push-baidu.mjs --dry-run --limit 10`，可以预览站点地图中前 10 个中文网址。默认选择中文，`--locale` 可指定 `zh`、`en`、`de`、`fr`、`ja` 或 `all`。省略 `--limit` 会选中相应语言的全部网址。

正式提交时，从本地环境变量 `BAIDU_PUSH_TOKEN` 读取令牌，去掉 `--dry-run` 即可提交。百度推送接口使用 HTTP，令牌会以明文传输。请在可信网络中操作，并按当日剩余额度设置数量。构建和部署不会自动推送。

## 参与维护

欢迎通过网站 `/submit/` 页面免登录推荐新站或报告死链，或在 GitHub 直接提交 Issue / Pull Request。具体格式见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可协议

- 站点代码与构建脚本：[MIT License](LICENSE)
- 目录数据（`data/`）与开放导出（`/catalog.json`、`/llms.txt`）：[CC BY 4.0](DATA_LICENSE.md)
