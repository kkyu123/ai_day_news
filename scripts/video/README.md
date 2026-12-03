# 渲染竖屏晨报

需要 Node.js 24+、ImageMagick 7（含 magick）、FFmpeg/FFprobe（含 xfade、libass、libx264），以及可用的微软雅黑字体。先在仓库根目录运行 npm ci。

## 输入

- 晨报 JSON：用已刊发的当期数据。新闻 ID、原文、利多/利空/分化、收盘点位与涨跌幅来自同一期，市场休市时按每项实际交易日显示。
- 口播 JSON：写入 work/。以新闻主体开头，念需要解释的事实，数字由口播和画面分担。每段的 beats 是若干 [口播, 字幕] 数组；字幕最多两行，可用 \n。不要把预告、序号或过渡套话写进正文。
- 口播稿内 stories 需覆盖该期全部新闻；markets 需覆盖快照里的全部指数，单个市场页最多四项，多时拆页。发布数据没有行情时可不传 markets。站点未覆盖的其他市场个股可用 supplementalQuotes 补充收盘日期、价格、涨跌幅、币种和 HTTPS 来源，不覆盖已刊发行情。
- 对有证据的盘后消息，可注明 `afterClose: { "market": "US", "tradeDate": "2026-12-01" }`。同市场且不晚于该日期的报价会标为「消息发布前」；较晚的报价不会套用此标识。「消息 · 利多/利空/分化」与行情数值分开展示。

以下是只有一条新闻、一个指数时的字段例子。真实制作时使用其对应日期和 ID：

~~~json
{
  "edition": "2026-01-02",
  "title": "AI 股市晨报",
  "opening": [["一月二日，AI 股市晨报。", "1 月 2 日 AI 股市晨报"]],
  "stories": [
    {
      "id": "sample-chip",
      "label": "芯片厂商",
      "lane": "硬件 · 样品",
      "headline": "公布芯片样品",
      "metrics": [["阶段", "原型"]],
      "note": "计划向部分客户送样",
      "beats": [["公司公布了芯片原型。", "公司公布了芯片原型"]]
    }
  ],
  "markets": [
    {"market": "US", "codes": ["IXIC"], "focus": "IXIC", "beats": [["纳指收涨。", "纳指收涨"]]}
  ]
}
~~~

## 编辑 QA（配音或渲染前必做）

~~~sh
npm run qa:video -- --edition public/editions/2026-01-02.json --script work/script.json --out work/editorial-qa.json
~~~

命令只生成待审记录，不会自动判定稿件通过。编辑或编辑代理逐段对照 evidence 的原文、报价和稿件，核对时间/因果/工程阶段，读一遍口播并核对字幕。修正后为最终稿重新生成记录：填写 reviewer、reviewedAt（UTC ISO 时间），实际通过的 checks 设为 true，每段填 status: "pass" 和具体的 note，整份 status 最后改为 "pass"。未核实的项目保持待审。

审核绑定晨报与口播的内容散列。改日期、事实数字、口播或字幕后，先重新审校；旧审核无法通过新稿。单纯复用配音或更换画面不需要重写未变化的口播记录。

## 渲染与成片 QA

用现成音频重剪，例如修改节奏、画面而口播未变：

~~~sh
npm run render:video -- --edition public/editions/2026-01-02.json --script work/script.json --qa work/editorial-qa.json --audio-manifest work/audio/voice-manifest.json --out work/brief.mp4
~~~

配音清单形如 {"provider":"MiniMax","clips":[{"id":"open","beat":0,"text":"一月二日，AI 股市晨报。","path":"voice/open.mp3"}]}。每句按场景 ID、从 0 开始的段内序号和口播原文匹配。音频路径相对于清单目录，中间调整画面不需要重新配音。开场 ID 为 open；新闻用其 ID；大盘用 market-us、market-cn、market-hk，同一市场后续页加 -2 等后缀。

要生成新配音，省略 --audio-manifest 参数，改用 --minimax，并在当前进程环境设置 MINIMAX_API_KEY。密钥不要写到稿件、清单或仓库。默认采用 MiniMax Speech 2.8 Turbo 的温暖闺蜜音色，分段合成；只在显式指定该选项时联网和产生配音用量。

成片为 1080×1920、30 fps、带 AAC 口播及烧录字幕的 MP4。指定一个新文件名，命令不覆盖旧片。编码后会完整解码并检查黑场、口播静音和音量、帧数、时长、字幕和淡入时序、大盘顺序。成片 QA 未通过就不复制到指定 MP4 路径；通过或失败的成片报告都保存在工作目录的 qa-report.json。成功时命令打印 QA 报告与渲染清单路径；字幕、干声和素材在被 Git 忽略的 work/ 目录。事实与行文仍由编辑逐段复核。

## 抖音发布材料（成片 QA 后）

每期交付的最后一步是给出一个 30 字以内的标题和 1 至 5 个相关话题。标题只写片中讲到的内容，不把收盘变化写成随后消息的结果。用对应成片和 QA 报告生成一份发布 TXT：

~~~sh
npm run release:douyin -- --video work/brief.mp4 --qa work/qa-report.json --title "AI 股市晨报｜芯片出口听证" --tag AI股市晨报 --tag 美股 --out work/抖音发布文案.txt
~~~

命令检查编辑 QA、成片 QA 和文件大小，不上传或投放。把发布 TXT、成片和 QA 报告放进同一个期号文件夹。标题可直接复制；话题每行一个，在发布页点「#添加话题」，逐项搜索并点选匹配结果。不要整段粘贴话题清单，搜不到匹配的话题可跳过。使用合成配音时，发布者按[平台内容标识规范](https://trust.douyin.com/article/7151778480801102)声明。

## 抖音封面（发布前最后一步）

标题、话题确认后，用同一期已通过 QA 的成片和报告生成一张封面。主画面突出一个片中出现的已核实数字，次要信息保持简短，并写清日期、原型或测试口径。不加片中未交代的提问，也不用并列新闻暗示因果。

封面 JSON 示例（实际使用本期事实和日期）：

~~~json
{
  "edition": "2026-01-02",
  "lead": "某芯片股收跌",
  "figure": "−2.00%",
  "context": "常规收盘",
  "tone": "down",
  "detail": {"label": "闪存原型", "figure": "约 3 微秒", "context": "厂商内测 · 平均读取延迟"}
}
~~~

~~~sh
npm run cover:douyin -- --video work/brief.mp4 --qa work/qa-report.json --spec work/cover.json --out work/抖音封面.png
~~~

输出 1080×1920 PNG，主要文字放在中央，便于按发布页预览确认裁切。发布前缩小检查，确保主数字和测试限定仍清楚。同一期只保留最终成片、QA 报告、发布文案和一张封面，不提交媒体或工作稿。此流程不上传、投放或发布作品。

## 通用节奏

- 一条新闻使用一张完整卡，标题、事实和行情在同一屏。片头后依次播新闻，最后播美股、A 股、港股。
- 换主题只做 9 帧（0.30 秒）的画面淡入。前一段口播已停，新口播在淡入结束后开始；没有闪现的独立标题页。
- 新闻卡淡入后可读至少 6 秒。大盘按行增加停留时间：3 秒加每个指数 1 秒。口播更长或字幕要延时，以较长的需求为准。
- npm run test:video 可检查审核版本锁定、淡入与最短停留、音画完整性及大盘排序和覆盖。
- 装有 FFmpeg 的环境运行 npm run test:video:media，可生成并验收真实短片，验证黑场拦截。
