# AI 股市晨报 · Signal Desk

覆盖美股、A 股、港股的每日要闻和可验证的个股交易计划。市场要闻支持按公司、股票代码或关键词检索本期／近 7 个已刊发期，叠加市场、专题、消息影响及出处筛选。新闻星标保存在当前浏览器，不需要账户；行情以各期注明的来源和时间为准。

网站：[GitHub Pages](https://kkyu123.github.io/ai_day_news/)

详情视图按晨报编排呈现三条优先读；列表视图可逐条展开事实、影响与来源。历史检索合并拥有相同事件 ID 的匹配版本，保留往期链接；同一家公司发生的不同事件分别展示。筛选参数可通过网址分享，不含自选内容。

## 开发

需要 Node.js 24+。

```sh
npm ci
npm run verify
npm run dev
```

网页资源或网页构建代码有改动时，运行 `npm run build:pages`，把生成的 `docs` 与源码一起提交。GitHub Pages 的发布源是 `main` 分支的 `/docs`，静态页面不需要后端或身份凭据。

## 制作视频

导出前须完成编辑 QA；编码后自动跑成片 QA。任一关未通过时不会输出发布 MP4。

交付前使用同一期通过 QA 的成片和报告，生成抖音标题、话题清单和一张最终封面；发布操作由创作者确认。

使用同一期晨报 JSON 和审过的口播稿生成竖屏视频。新闻在前、大盘在后；标题与正文同屏，支持复用已合成的配音。参见[视频制作说明](scripts/video/README.md)。视频、配音缓存和工作稿不提交到仓库。

## 发布新一期

由北京时间 07:00 的晨报任务联网核查新闻并生成当期 JSON。使用 `lib/edition.ts` 的结构（以已发稿件为例），包括 0–10 条新闻、具体标的 `tradePlans`、触发／失效条件和可核实原文。没有证据时不凑数，也不把未触发的看法写成成交指令。只有用于公开网页的内容才能提交。

给同一事件的后续更新沿用原 `news.id`；同一标的的不同事件使用不同 ID。已核对的出处可选填 `sources[].kind`：`primary` 表示发布方原文或官方文件，`media` 表示媒体报道。转载官方文件不自动算一手，多个链接也不等于多方独立核验。

在已登录且能写入目标仓库的 GitHub CLI 环境中：

```sh
npm run publish:edition -- /absolute/path/to/edition.json --dry-run
npm run publish:edition -- /absolute/path/to/edition.json
```

命令在同一提交中更新源数据与 Pages 发布目录的日期存档和索引，按远端 HEAD 原子提交并读回确认。相同内容可重试；不覆盖更新截稿。发布任务依赖运行环境的 GitHub CLI 登录，部署流程本身不生成新闻。

### 挂载同一期视频

文字版可以先上线。对应视频出片后会以折叠卡片显示在期号下方，展开才加载播放器。成片 QA 通过并生成 1080×1920 封面后，用同一期的晨报 JSON、审校口播 JSON 和渲染产生的 QA 报告执行：

```sh
npm run publish:video -- --edition /absolute/edition.json --script /absolute/script.json --qa /absolute/qa-report.json --video /absolute/final.mp4 --poster /absolute/cover.png --title "当期标题" --dry-run
npm run publish:video -- --edition /absolute/edition.json --script /absolute/script.json --qa /absolute/qa-report.json --video /absolute/final.mp4 --poster /absolute/cover.png --title "当期标题"
```

命令核对同一份网站稿件、口播和成片哈希，只把最终 MP4 和 PNG 上传到 GitHub Releases，并在公开下载校验后按远端 HEAD 原子更新 `public/videos/index.json` 与 `docs/videos/index.json`。大文件不进入 Git 历史；报告、口播、配音及缓存保持本地。重复运行同一成品不会重复上传。正文修订后，播放器只显示与当前截稿版本吻合的视频；媒体缺失或挂载失败不影响新闻阅读。发布后确认 Pages 已上线，再在对应期号展开并测试播放。这个流程只更新网站，不向抖音发布。

发布新稿时，若未提供 `marketSnapshot`，发布脚本会按截稿时间采集三地市场的最近一次常规收盘和关联标的行情。收盘涨跌幅比较上一交易日，不含盘前、盘后；同一期视频使用相同 JSON。行情缺失时按缺失显示，不回填后续交易的数据。旧期存档保留原样。

仅采集并核查、不发布时：

```sh
node scripts/capture-market.mjs /absolute/path/to/edition.json /absolute/path/to/edition-with-quotes.json
```

