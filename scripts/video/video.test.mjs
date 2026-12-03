import assert from "node:assert/strict";
import test from "node:test";
import { prepareEditorial, requireEditorial } from "./editorial.mjs";
import { inspectMedia, timelineFindings } from "./media-qa.mjs";
import { buildProject } from "./project.mjs";
import { assemblePcm, dissolveFrames, fps, planTimeline, sampleRate, samplesPerFrame, wrapCaption } from "./timeline.mjs";

const beat = [["给出一条新闻。","一条新闻"]];
const scenes = [
  {id:"open",kind:"open",beats:beat},
  {id:"story",kind:"story",beats:[...beat,...beat]},
  {id:"market-us",kind:"market",indices:[{},{},{},{}],beats:beat},
  {id:"market-hk",kind:"market",indices:[{},{}],beats:beat},
];
test("一个主题一张完整卡，取消独立闪切，保证读图时间",()=>{
  const lengths=Array(5).fill(sampleRate);
  const t=planTimeline(scenes,lengths);
  assert.equal(t.shots.length,scenes.length);
  assert.deepEqual(t.shots.map(s=>s.id),scenes.map(s=>s.id));
  assert.equal(t.shots[0].fade,0);
  assert.equal(t.shots[1].fade,dissolveFrames);
  assert.ok(t.shots[1].stableFrames>=6*fps);
  assert.ok(t.shots[2].stableFrames>=7*fps);
  assert.ok(t.shots[3].stableFrames>=5*fps);
  let end=0;
  for(const shot of t.shots) {
    assert.equal(shot.start,end);
    assert.equal(shot.cues.at(-1).end,shot.end);
    assert.ok(shot.cues[0].start>=shot.start+shot.fade);
    assert.equal(shot.end-shot.start,shot.frames);
    end=shot.end;
  }
  assert.equal(end,t.frames);
});

test("字幕延长到可读时长，淡入期间没有旧段的声音",()=>{
  const timings=planTimeline(scenes,Array(5).fill(sampleRate));
  const clips=Array.from({length:5},()=>Buffer.alloc(sampleRate*2,0x31));
  const wav=assemblePcm(timings,clips);
  assert.equal(wav.length,timings.frames*samplesPerFrame*2);
  for(const shot of timings.shots){
    const { start, cues }=shot;
    assert.ok(cues[0].start>start);
    assert.ok(wav.subarray(start*samplesPerFrame*2,cues[0].start*samplesPerFrame*2).every(v=>v===0));
    for (const cue of cues){
      assert.ok(cue.end-cue.start>=1.4*fps);
      const voiceStart=cue.start*samplesPerFrame*2;
      assert.equal(wav[voiceStart],0x31);
      assert.equal(wav[voiceStart+sampleRate*2],0);
    }
  }
  assert.throws(()=>assemblePcm(timings,[Buffer.alloc(1),...clips.slice(1)]),/音频帧数/);
  assert.throws(()=>planTimeline(scenes,[1]),/声轨数量/);
});

test("字幕在移动安全区内换行，保留代码和涨跌幅",()=>{
  const caption=wrapCaption("英伟达 12 月 2 日收跌 3.16%。晚间举行芯片出口听证。");
  assert.equal(caption.split("\n").length,2);
  assert.ok(caption.includes("3.16%"));
  assert.throws(()=>wrapCaption("这是单句字幕。".repeat(12)),/最多两行/);
});

const source={label:"发布机构",url:"https://example.com/news"};
const q=(market,symbol,name)=>({market,symbol,name,tradeDate:"2026-12-01",close:100,changePct:1,source});
const date="2026-12-02";
const edition={
  date,asOf:"2026-12-02T07:00:00+08:00",headline:"测试晨报",summary:"用于渲染验证",note:"仅一条测试新闻",
  news:[{id:"chip-release",sourceDate:"2026-12-01",title:"芯片原型公布",fact:"厂商公布功能样品。",why:"等待验证数据。",
    watch:"跟踪首次送样。",direction:"mixed",sector:"芯片与算力",sources:[source],tickers:[{market:"OTHER",symbol:"285A",name:"测试公司"}]}],
  recommendations:[], calendar:[],
  marketSnapshot:{asOf:"2026-12-02T07:00:00+08:00",indices:[q("US","IXIC","纳指"),q("CN","000001","上证"),q("HK","HSI","恒指")],stocks:[]},
};
const script={
  edition:date,title:"测试晨报",opening:beat,
  stories:[{id:"chip-release",label:"测试公司",headline:"芯片原型",metrics:[["阶段","样品"]],beats:beat}],
  markets:[{market:"HK",codes:["HSI"],beats:beat},{market:"US",codes:["IXIC"],beats:beat},{market:"CN",codes:["000001"],beats:beat}],
  supplementalQuotes:[{market:"OTHER",symbol:"285A",tradeDate:"2026-12-01",close:9000,changePct:1.2,currency:"JPY",source}],
};
test("行情从晨报绑定，三地大盘只放在新闻之后",()=>{
  const {scenes}=buildProject(edition,script);
  assert.deepEqual(scenes.map(s=>s.id),["open","chip-release","market-us","market-cn","market-hk"]);
  assert.deepEqual(scenes[1].sources,[source]);
  assert.deepEqual(scenes[1].quotes,script.supplementalQuotes);
  assert.equal(scenes[2].indices[0].tradeDate,"2026-12-01");
  assert.equal(scenes[2].indices[0].close,100);
});

test("漏项、重复或跨期输入在渲染前报错",()=>{
  assert.throws(()=>buildProject(edition,{...script,markets:script.markets.slice(1)}),/缺少.*HK:HSI/);
  assert.throws(()=>buildProject(edition,{...script,markets:[...script.markets,script.markets[0]]}),/重复.*HK:HSI/);
  assert.throws(()=>buildProject(edition,{...script,stories:[]}),/全部新闻/);
  assert.throws(()=>buildProject(edition,{...script,edition:"2026-12-03"}),/日期/);
  assert.throws(()=>buildProject(edition,{...script,supplementalQuotes:[{...script.supplementalQuotes[0],tradeDate:"2026-12-03"}]}),/未来日期/);
  const untrusted={...script.supplementalQuotes[0],source:{...source,url:"无效链接"}};
  assert.throws(()=>buildProject(edition,{...script,supplementalQuotes:[untrusted]}),/HTTPS 行情来源/);
});

test("编辑 QA 绑定审过的版本，提交空白、删段或改稿均拦截",()=>{
  const project=buildProject(edition,script);
  const review=prepareEditorial(edition,script,project);
  assert.throws(()=>requireEditorial(edition,script,project,undefined),/记录缺失/);
  assert.throws(()=>requireEditorial(edition,script,project,review),/尚未通过/);
  review.status="pass";
  review.reviewer="测试编辑";
  review.reviewedAt="2026-12-02T00:00:00Z";
  for(const k of Object.keys(review.checks)) review.checks[k]=true;
  assert.throws(()=>requireEditorial(edition,script,project,review),/通过记录/);
  review.sections=review.sections.map(({id})=>({id,status:"pass",note:"已对照该段原文、日期和口播。"}));
  const reordered=Object.fromEntries(Object.entries(script).reverse());
  assert.equal(requireEditorial(edition,reordered,project,review).status,"pass");
  const changed={...script,title:"更改了口播文件"};
  assert.throws(()=>requireEditorial(edition,changed,project,review),/不匹配/);
  assert.throws(()=>requireEditorial(edition,script,project,{...review,sections:review.sections.slice(1)}),/全部新闻和大盘/);
  assert.throws(()=>requireEditorial(edition,script,project,{...review,checks:{...review.checks,logicAndScope:false}}),/检查未通过/);
});

test("盘后标签只能使用关联市场及本期已有的交易日",()=>{
  const current=structuredClone(edition);
  current.news[0].tickers.push({symbol:"TEST",name:"测试美股公司",market:"US"});
  const afterClose={market:"US",tradeDate:"2026-12-01"};
  const input={...script,stories:[{...script.stories[0],afterClose}]};
  assert.deepEqual(buildProject(current,input).scenes[1].afterClose,afterClose);
  assert.throws(()=>buildProject(edition,input),/关联市场/);
  const future={...input,stories:[{...input.stories[0],afterClose:{...afterClose,tradeDate:"2026-12-03"}}]};
  assert.throws(()=>buildProject(current,future),/交易日/);
});

test("时间轴 QA 拦截短卡片、淡入中播报及大盘顺序错误",()=>{
  const timing=planTimeline(scenes,Array(5).fill(sampleRate));
  assert.deepEqual(timelineFindings({scenes},timing),[]);
  const broken=structuredClone(timing);
  const story=broken.shots[1];
  story.stableFrames=18;
  story.cues[0].start=story.start;
  broken.shots[3].kind="story";
  const failure=timelineFindings({scenes},broken).join("、");
  assert.match(failure,/最短阅读时间/);
  assert.match(failure,/与淡入重叠/);
  assert.match(failure,/大盘分段/);
});

test("媒体 QA 拦截黑帧、缺音轨、静音口播、异常响度和帧数",()=>{
  const timing=planTimeline(scenes,Array(5).fill(sampleRate));
  const probe={format:{duration:timing.frames/fps},streams:[
    {codec_type:"video",codec_name:"h264",pix_fmt:"yuv420p",width:1080,height:1920,avg_frame_rate:"30/1",nb_frames:timing.frames},
    {codec_type:"audio",codec_name:"aac",channels:1,sample_rate:"48000"},
  ]};
  const clean="mean_volume: -16.0 dB\nmax_volume: -1.8 dB\n";
  assert.deepEqual(inspectMedia(probe,clean,timing).failures,[]);
  const cue=timing.shots[1].cues[0];
  const silence=cue.start/fps;
  const log=clean+"black_start:0 black_end:0.0667 black_duration:0.0667\nsilence_start: "+silence+"\nsilence_end: "+(silence+1.02)+" | silence_duration: 1.02\n";
  const bad=inspectMedia(probe,log,timing).failures.join("、");
  assert.match(bad,/黑场/);
  assert.match(bad,/口播大部分为静音/);
  assert.match(inspectMedia(probe,"mean_volume: -32.0 dB\nmax_volume: 0.0 dB",timing).failures.join("、"),/峰值/);
  const probe2=structuredClone(probe);
  probe2.streams.pop();
  probe2.streams[0].nb_frames--;
  const wrong=inspectMedia(probe2,clean,timing).failures.join("、");
  assert.match(wrong,/帧数/);
  assert.match(wrong,/AAC/);
});
