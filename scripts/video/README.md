# 渲染竖屏晨报

需要 Node.js 24+、ImageMagick 7（含 magick）、FFmpeg/FFprobe（含 xfade、libass、libx264），以及可用的微软雅黑字体。先在仓库根目录运行 npm ci。

## 输入

- 晨报 JSON：用已刊发的当期数据。新闻 ID、原文、利多/利空/分化、收盘点位与涨跌幅来自同一期，市场休市时按每项实际交易日显示。
- 口播 JSON：写入 work/。以新闻主体开头，念需要解释的事实，数字由口播和画面分担。每段的 beats 是若干 [口播, 字幕] 数组；字幕最多两行，可用 \n。不要把预告、序号或过渡套话写进正文。
- 口播稿内 stories 需覆盖该期全部新闻；markets 需覆盖快照里的全部指数，单个市场页最多四项，多时拆页。发布数据没有行情时可不传 markets。站点未覆盖的其他市场个股可用 supplementalQuotes 补充收盘日期、价格、涨跌幅、币种和 HTTPS 来源，不覆盖已刊发行情。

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

## 渲染

用现成音频重剪，例如修改节奏、画面而口播未变：

~~~sh
npm run render:video -- --edition public/editions/2026-01-02.json --script work/script.json --audio-manifest work/audio/voice-manifest.json --out work/brief.mp4
~~~

配音清单形如 {"provider":"MiniMax","clips":[{"id":"open","beat":0,"text":"一月二日，AI 股市晨报。","path":"voice/open.mp3"}]}。每句按场景 ID、从 0 开始的段内序号和口播原文匹配。音频路径相对于清单目录，中间调整画面不需要重新配音。开场 ID 为 open；新闻用其 ID；大盘用 market-us、market-cn、market-hk，同一市场后续页加 -2 等后缀。

要生成新配音，省略 --audio-manifest 参数，改用 --minimax，并在当前进程环境设置 MINIMAX_API_KEY。密钥不要写到稿件、清单或仓库。默认采用 MiniMax Speech 2.8 Turbo 的温暖闺蜜音色，分段合成；只在显式指定该选项时联网和产生配音用量。

成片为 1080×1920、30 fps、带 AAC 口播及烧录字幕的 MP4。指定一个新文件名，命令不覆盖旧片。命令输出校验后的 MP4 和渲染清单路径；字幕、干声和工作素材在被 Git 忽略的 work/ 目录。

## 通用节奏

- 一条新闻使用一张完整卡，标题、事实和行情在同一屏。片头后依次播新闻，最后播美股、A 股、港股。
- 换主题只做 9 帧（0.30 秒）的画面淡入。前一段口播已停，新口播在淡入结束后开始；没有闪现的独立标题页。
- 新闻卡淡入后可读至少 6 秒。大盘按行增加停留时间：3 秒加每个指数 1 秒。口播更长或字幕要延时，以较长的需求为准。
- npm run test:video 可检查淡入、最短停留、配音和字幕对齐，以及大盘排序和覆盖。
