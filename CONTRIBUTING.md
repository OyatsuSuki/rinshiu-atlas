# 参与维护 RINSHIU Atlas

无论你是熟悉某位哲学家版本考据的研究者，还是平时积累了不少好用开放数据库的学生，都欢迎参与补充与纠错。

## 方式一：免登录提交（推荐给非 GitHub 读者）

直接打开网站「推荐与报错」（`/submit/`），只需用你顺手的一种语言填写项目原名、公开入口网址与一句话用途。提交内容会转为本仓库的公开 GitHub Issue 等待核验，请勿填写个人隐私信息。

## 方式二：提交 Pull Request 新增项目

1. 在 `data/items/` 下新建 `<slug>.yaml`（文件名须与字段 `id` 一致，小写字母与短横线组成）。
2. **`catalogNo` 可省略**：为避免多人并发 PR 抢号冲突，投稿时无需填写 `catalogNo`，合入主干前由维护者统一顺延编号。
3. **`summary` 只需填写至少一种语言**（`zh` / `en` / `de` / `fr` / `ja`），其余语种在缺省时会自动回退，后续由维护者补全。
4. 所有 `kind`、`capabilities`、`languages`、`access`、`subjects` 值须来自 `data/taxonomy.yaml`；如需新增主题或哲学家标签，可在 `data/taxonomy.yaml` 同步补齐五语名称。
5. 提交前在本地运行验证：

```bash
pnpm check
pnpm test
pnpm build
```

## 卡片字段最小示例

```yaml
id: example-edition
title: Example Critical Edition
titleLang: de
localizedTitle:
  zh: 示例批判数字版
abbreviations:
  - ECE
aliases:
  - 示例别名
summary:
  zh: 一句话说明这个数据库最值得拿来做什么。
links:
  - url: https://example.org/
    label:
      zh: 访问主站
      en: Main Portal
    primary: true
access: open
kind:
  - digital-edition
capabilities:
  - full-text
languages:
  - de
subjects:
  - philosophy
addedAt: "2026-12-17"
```
