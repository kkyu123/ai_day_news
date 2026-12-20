# AI 股市晨报

为刚开始投资的读者整理美股、A 股、港股的 AI 消息。先看当天最值得问的一个问题，再按“还没买 / 已持有”阅读个股建议。选择只切换阅读角度，不推断持仓，不传给服务器。星标自选单独保存在本机浏览器中。

网站：[GitHub Pages](https://kkyu123.github.io/ai_day_news/)

简读视图展示事实、影响和下一步；列表视图可逐条展开。点带虚线的词查解释，点新闻下的建议可以核对本期同一只股票的条件和风险。按公司、股票代码、关键词检索本期或最近 7 个已刊发期，可按市场、专题、消息影响、来源筛选。历史检索合并相同事件 ID 的匹配版本，保留往期链接；不同事件分别展示。网址可分享筛选，不含自选和持仓视角。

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

### 新手版编辑与 QA（自 2026-12-20 起）

1. **先回答一个问题。** `headline` 36 字以内；`summary` 125 字以内，第一句给当前判断，再解释原因和下一次核对时间。没有信号就说清为什么先不买。大涨、进指数、业务增长分开核实。核对上期仍在等待的判断；若新证据改变判断，说明哪条证据变了。没有新证据不编“命中”或“已触发”。
2. **一条新闻讲透一件事。** `title` ≤46 字，`stage` ≤12 字（内部测试、客户验收、已签约等），`fact` ≤112 字回答谁做了什么，`why` ≤88 字解释谁能赚钱或多花钱，`watch` ≤66 字给读者一个接下来能查的信号。首次使用术语要说明白，型号、测量条件和限制放在可展开的 `detail`（可选，≤260 字）。区分客户实测与厂商测试、签约与收款。利多/利空是业务影响，和当天股价涨跌分别写。
3. **按关注优先级而非涨幅放建议，首页先显示前三只。** `tradePlans` 可为空，不能仅根据新闻方向或股价推导买卖。每项的 `guide.newsId` 必须指向本期现有新闻，且包含同市场、同代码股票。分别编写 `guide.entry`（还没买）和 `guide.holding`（已持有），各有 `label`（≤8 字，现在怎么做）及 `reason`（≤62 字，为什么、下一步）。非 `long` 必填 `guide.entryCheck`（≤120 字）：没持仓者何时重新看、何时继续等，不拿加减仓或做空条件当买入信号。做空只标进阶风险，新手不参与。
4. **给出能查的条件。** `rationale` 写事实和依据，`trigger` ≤115 字说清核查时间、指标、达标后才考虑的动作；`invalidation` ≤90 字给出何时取消、退出或到期；`risk` ≤90 字说出主要风险。数字附来源、单位、比较基期和计算方法。只用有意义的参照值，不猜目标价、上涨概率或仓位比例。标明观察方法与公司指引的区别。不假定读者持有股票，不把条件当下单指令。
5. **发稿前**对照原始来源复算、对照两种视角查矛盾，检查价格交易日与新闻日期，按 `lib/reader.ts` 的 `publishSchema` 跑下方 dry-run。旧存档仍按原格式读取。新稿示例见 [12 月 20 日](public/editions/2026-12-20.json)。验证时还要看 `lib/edition.ts` 的 `editionSchema` 以及远端最新脚本；不能用旧版发布脚本跳过检查。

### 发布步骤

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

发布新稿时，若未提供 `marketSnapshot`，发布脚本会按截稿时间采集三地市场的最近一次常规收盘和关联标的行情。收盘涨跌幅比较上一交易日，不含盘前、盘后。大盘折线只用行情源的五条逐日收盘，不够五条就不画，不补未来数据。旧期存档保留原样。暂停视频期间只更新文字版。

仅采集并核查、不发布时：

```sh
node scripts/capture-market.mjs /absolute/path/to/edition.json /absolute/path/to/edition-with-quotes.json
```

