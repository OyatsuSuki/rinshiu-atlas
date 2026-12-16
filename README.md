# RINSHIU Atlas (`atlas.rinshiu.com`)

**RINSHIU Atlas** 是一份面向中、英、德、法、日五语读者的开放学术文献路标目录，收录正规公开的原典数字版、辞书与书信索引、开放获取（OA）图书与出版社、多语国家数字馆藏、学术百科与论文仓储。

站点与 [rinshiu.com](https://rinshiu.com/) 共享「精密光学实验室 × 瑞士印刷版式」视觉体系，采用纯静态生成（Astro 7 + Tailwind CSS v4）部署在 Cloudflare Workers Static Assets 上，并附带零账号门槛的社区推荐与报错接口。

## 核心特性

- **瑞士测绘印版与馆藏分布尺**：首页默认展示五列编目清单（Index Ledger，带永久编目号 `001`–`054`），可切换双栏馆藏卡片视图；顶部数据驱动的馆藏分布尺随筛选实时高亮命中项。
- **多维标签与多语检索**：纯前端即时检索支持变音符与北欧/德语字符归一化（如 `Søren` / `Soren`、`Persée` / `Persee`、`Böhlau`、`daß`）及标准版缩写（`AA`、`MEGA`、`MEW`、`SKS`、`eKGWB`、`SEP`），并提供五维可组合筛选与可分享 URL 状态。
- **五语支持与优雅回退**：提供 `/`（中文）、`/en/`、`/de/`、`/fr/`、`/ja/` 完整路由；界面与受控标签 100% 五语对等，卡片简介支持单语投稿并在缺省语种时自动回退并轻标语种代码。
- **开放数据与 AI 复用**：构建时自动产出 [`/catalog.json`](https://atlas.rinshiu.com/catalog.json)（CC BY 4.0）与 [`/llms.txt`](https://atlas.rinshiu.com/llms.txt)，供研究脚本与 AI Agent 直接读取。

## 本地开发与校验

```bash
pnpm install
pnpm dev          # 本地开发服务器
pnpm check        # Astro + 前端与 Worker 双 tsconfig 检查
pnpm test         # Vitest 全套测试（视觉令牌、五语、Schema、60 URLs、筛选、导出、Worker）
pnpm build        # 生产静态构建（输出至 dist/）
pnpm check:links  # 巡检目录外链可达性
```

## 参与维护

欢迎通过网站 `/submit/` 页面免登录推荐新站或报告死链，或在 GitHub 直接提交 Issue / Pull Request。具体格式见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可协议

- 站点代码与构建脚本：[MIT License](LICENSE)
- 目录数据（`data/`）与开放导出（`/catalog.json`、`/llms.txt`）：[CC BY 4.0](DATA_LICENSE.md)
