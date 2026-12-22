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

### 跟踪与复盘（12 月 22 日起）

打开首页的「管理持仓」，勾选本期股票或已经加入星标自选的股票。只在这个浏览器保存名称、市场和代码，清空后保存即可删除。没有选择时显示公开的重点研究，不把它当成用户持仓。打开「按持仓」时，有标记的看持有建议，其余看入场观察；切换期号不会用新消息补旧期。没有报价或可比数据的地方保留空缺。

新一期使用 [完整 JSON 示例](public/editions/2026-12-22.json)。旧档原样读取。除原有字段外：

* 每条新闻填 `grade`：S 改变关键判断的进展、A 可能影响几个季度业绩、B 行业动态、C 尚待验证的前沿技术。先分级再按编辑优先级排列，前三条优先。不要为了凑等级夸大消息；C 不关联交易建议。没有产业联系的理论研究仍只在对话中单列。
* `desk.focus` 按 NVDA、ANT 顺序填写公开研究。填 ticker、benchmark（SOX / IXIC）、可选同行 peer、stance、headline、short、outlook、movement、risk、next、axes、sources。短期股价与长期生意分开。outlook 与各条 axes[].shift 的 better/flat/worse/unknown 均为**相对上期的证据变化**；无新证据保留未变或待验证。movement 比较同日大盘和行业，无法确认原因就直说。每家附具体核实日期、指标、风险、原文；不写任何人的持仓信息。可选 desk.flows 仅用有日期和出处的真实资金数据。
* `valuation` 只填收盘交易日 session 可对应的同日口径。period 是财务期末，forwardPE 是预期市盈率，ps 是滚动市销率，growth 是单季营收同比（百分数），margin 是近四季毛利率（百分数），fcf 是近四季自由现金流（亿美元），high52 是 52 周内盘中高点（上市不足一年用上市以来）。缺少值用 null，缺整个估值则省略 valuation、填 gap 说明，禁止把旧估值标成新日期。forwardHistory 用同源历年财年末远期市盈率，按年升序；样本不足 3 个不算分位。分位=低于本期的样本数/样本数，不作全历史估计。takeaway 说清估值前提，sources 给出处。个股五日走势由行情脚本生成。
* 先读上一期及 `public/reviews/YYYY-MM-DD.json`，运行 `npm run review:open`。在 `desk.checks` 按首次期号 since、ticker、action 复核。每个新增条件于下一期首次检查；未确认的每 7 天内至少检查一次。给 reason、source 和 status（waiting 未达到、unknown 查无新披露、met 有证据满足、void 撤回、expired 到期）。仅 met 填实际交易日 metOn；不得靠涨跌或模型猜测触发。沿用相同条件的 tradePlan 填 since 指向原期，不能重复计数；若观察依据、条件或周期实质改变则撤回旧项并新建。已触发仍需追踪失效理由，后续变化写进跟踪和新闻，不抹掉原来的触发记录。
* `scripts/reviews.mjs` 按首次计划保存原条件、更新证据和基准。从条件满足的常规收盘起，以同市场基准的第 5、20、60 个交易日收盘价计算价格涨跌（非实际交易、不含股息、税费和汇率），再减去基准涨跌得到百分点差。美股用纳斯达克综合指数，港股用恒生指数，沪深按市场选上证或深成指。行情有缺口或发生拆股使基准点不一致时，保留已核对值，不补造后续成绩。每次发布生成独立的复盘快照，已完结记录滚动保留 120 天，旧快照仍可查阅。每周检查误判、失效和缺数原因。

### 发布步骤

北京时间 06:10 开始准备，目标 07:00 可读，07:10 再核验。运行环境需要在线；按实际截稿时间写入 asOf，构建和网络有延迟时标注补发。使用 `lib/edition.ts` 的结构（以已发稿件为例），包括 0–10 条新闻、具体标的 `tradePlans`、触发／失效条件和可核实原文。没有证据时不凑数，也不把未触发的看法写成成交指令。只有用于公开网页的内容才能提交。

给同一事件的后续更新沿用原 `news.id`；同一标的的不同事件使用不同 ID。已核对的出处可选填 `sources[].kind`：`primary` 表示发布方原文或官方文件，`media` 表示媒体报道。转载官方文件不自动算一手，多个链接也不等于多方独立核验。

在已登录且能写入目标仓库的 GitHub CLI 环境中：

```sh
npm run review:open
node scripts/capture-market.mjs /absolute/path/to/draft.json /absolute/path/to/edition.json
npm run publish:edition -- /absolute/path/to/edition.json --dry-run
npm run publish:edition -- /absolute/path/to/edition.json --morning
npm run check:live -- YYYY-MM-DD
```

运行前同步远端 main，dry-run 校验本机上一期与复盘。--morning 仅限北京时间当天，若提前完成则等待至 06:58:45 再提交以预留构建时间（保留进程并等待）；人工即时更新可去掉该参数。正式发布基于同一远端 HEAD 生成复盘，原子提交 public/、docs/ 两份稿件、两份复盘和两份索引。提交前检查版本，不覆盖后发稿和已发条件。读回仓库后轮询 Pages，核对实际公开的首页、索引、日期、全稿和复盘。超时应先查远端和构建状态，再运行 check:live，勿反复提交。行情缺项、GitHub 读取失败会重试一次，提交结果不明确时先核实 HEAD。只要公开核验未通过，就不报已上线。部署流程本身不生成新闻。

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
