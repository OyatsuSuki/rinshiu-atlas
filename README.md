# RINSHIU Atlas (`atlas.rinshiu.com`)

**RINSHIU Atlas** 是一份面向中、英、德、法、日五语读者的开放学术文献路标目录，收录正规公开的原典数字版、辞书与书信索引、开放获取（OA）图书与出版社、多语国家数字馆藏、学术百科与论文仓储。

站点与 [rinshiu.com](https://rinshiu.com/) 共享「精密光学实验室 × 瑞士印刷版式」视觉体系，采用纯静态生成（Astro 7 + Tailwind CSS v4）部署在 Cloudflare Workers Static Assets 上，并附带零账号门槛的社区推荐与报错接口。

## 核心特性

- 首页的 **六个分类书架** 与馆藏分布尺一一对应，默认收起。198 项资源也可按主题（`?group=subject`）或语种（`?group=language`）分组。每架每次展开 12 张卡片，切换到清单视图（`?view=ledger`）后每次展开 20 行。检索、筛选和专题页直接展示结果，每次加载 24 项。
- **检索结果** 在停止输入约 180 毫秒后更新。检索词有变化时，星盘与星图在停顿约 420 毫秒后联动一次。按回车或清空可立即触发，输入法选词期间保持静默。
- **多维标签与多语检索**：纯前端即时检索支持变音符与北欧/德语字符归一化（如 `Søren` / `Soren`、`Persée` / `Persee`、`Böhlau`、`daß`）及标准版缩写（`AA`、`MEGA`、`MEW`、`SKS`、`eKGWB`、`SEP`），并提供五维可组合筛选与可分享 URL 状态。
- **五语支持与优雅回退**：提供 `/`（中文）、`/en/`、`/de/`、`/fr/`、`/ja/` 完整路由；界面与受控标签 100% 五语对等，卡片简介支持单语投稿并在缺省语种时自动回退并轻标语种代码。
- **开放数据与 AI 复用**：构建时自动产出 [`/catalog.json`](https://atlas.rinshiu.com/catalog.json)（CC BY 4.0）与 [`/llms.txt`](https://atlas.rinshiu.com/llms.txt)，供研究脚本与 AI Agent 直接读取。

## 本地开发与校验

```bash
pnpm install
pnpm dev          # 本地开发服务器
pnpm check        # Astro + 前端与 Worker 双 tsconfig 检查
pnpm test         # Vitest 全套测试（视觉令牌、五语、Schema、编目、书架、筛选、导出、Worker）
pnpm build        # 生产静态构建（输出至 dist/）
pnpm check:links  # 巡检目录外链可达性
```

构建后可用 `python3 -m http.server 4376 --bind 127.0.0.1 --directory dist` 启动本地预览。在安装了 Playwright 与 Chrome 的环境中，另开终端运行浏览器校验。截图保存至 `/tmp/atlas-v7-shots/`。

```bash
node scripts/check-resonance.mjs http://127.0.0.1:4376/
node scripts/check-matrix.mjs http://127.0.0.1:4376/
```

## 参与维护

欢迎通过网站 `/submit/` 页面免登录推荐新站或报告死链，或在 GitHub 直接提交 Issue / Pull Request。具体格式见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可协议

- 站点代码与构建脚本：[MIT License](LICENSE)
- 目录数据（`data/`）与开放导出（`/catalog.json`、`/llms.txt`）：[CC BY 4.0](DATA_LICENSE.md)
