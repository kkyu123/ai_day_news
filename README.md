# AI 股价晨报 · Signal Desk

覆盖美股、A 股、港股的每日要闻和可验证的个股交易计划。页面可筛选影响方向、查看加仓／减持／做多／做空的条件并回看往期。行情以注明的来源和时间为准；本站没有下单入口。

网站：[GitHub Pages](https://kkyu123.github.io/ai_day_news/)

## 开发

需要 Node.js 24+。

```sh
npm ci
npm run verify
npm run dev
```

提交到 `main` 后，GitHub Actions 校验晨报数据并发布 Pages。静态页面和晨报不包含身份凭据。

## 发布新一期

由北京时间 07:00 的晨报任务联网核查新闻并生成当期 JSON。使用 `lib/edition.ts` 的结构（以已发稿件为例），包括 0–10 条新闻、具体标的 `tradePlans`、触发／失效条件和可核实原文。没有证据时不凑数，也不把未触发的看法写成成交指令。只有用于公开网页的内容才能提交。

在已登录且能写入目标仓库的 GitHub CLI 环境中：

```sh
npm run publish:edition -- /absolute/path/to/edition.json --dry-run
npm run publish:edition -- /absolute/path/to/edition.json
```

命令同时写入日期存档与索引，按远端 HEAD 原子提交、读回确认。相同内容可重试；不覆盖更新截稿。部署由 GitHub Actions 在提交后执行。此仓库的部署流程不负责生成新闻。

