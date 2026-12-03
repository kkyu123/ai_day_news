import assert from "node:assert/strict";
import test from "node:test";
import { buildDouyinCover, coverSize } from "./cover.mjs";

const input={
  spec:{
    edition:"2026-01-02",lead:"公司收跌",figure:"−3.16%",context:"昨日常规收盘",tone:"down",
    detail:{label:"闪存原型",figure:"约 3 微秒",context:"厂商内测平均读取延迟"},
  },
  report:{
    edition:"2026-01-02",status:"pass",editorial:{edition:"2026-01-02",status:"pass"},
    media:{status:"pass",probe:{format:{size:"12345"}}},
  },
  videoBytes:12345,
};
test("封面保留主数据和原型口径，画幅为竖版",()=>{
  const svg=buildDouyinCover(input);
  assert.deepEqual(coverSize,{width:1080,height:1920});
  assert.match(svg,/viewBox="0 0 1080 1920"/u);
  assert.match(svg,/−3.16%/u);
  assert.match(svg,/厂商内测平均读取延迟/u);
  assert.match(svg,/01\.02/u);
});
test("封面拒绝其它期号、未通过 QA 的成片和多行堆字",()=>{
  assert.throws(()=>buildDouyinCover({...input,spec:{...input.spec,edition:"2026-01-03"}}),/期号/);
  assert.throws(()=>buildDouyinCover({...input,videoBytes:12344}),/视频大小/);
  assert.throws(()=>buildDouyinCover({...input,report:{...input.report,status:"pending"}}),/通过/);
  assert.throws(()=>buildDouyinCover({...input,spec:{...input.spec,lead:"标题\n另起行"}}),/单行/);
});
