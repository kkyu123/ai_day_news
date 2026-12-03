import assert from "node:assert/strict";
import test from "node:test";
import { buildDouyinCopy } from "./douyin.mjs";

const report={
  edition:"2026-01-02",status:"pass",
  editorial:{edition:"2026-01-02",status:"pass"},
  media:{status:"pass",probe:{format:{size:"12345"}}},
};
const input={title:"AI 股市晨报｜芯片出口听证",tags:["AI股市晨报","#美股"],report,videoBytes:12345};
test("通过 QA 的成片生成一份可复制的标题和话题",()=>{
  assert.equal(buildDouyinCopy(input),"标题：AI 股市晨报｜芯片出口听证\n\n话题：点击「#添加话题」，逐项搜索并点选候选话题。\nAI股市晨报\n美股\n");
});
test("发布材料拦截未过审、错配成片和不合法的标题标签",()=>{
  assert.throws(()=>buildDouyinCopy({...input,report:{...report,editorial:{...report.editorial,status:"pending"}}}),/通过/);
  assert.throws(()=>buildDouyinCopy({...input,report:{...report,media:{...report.media,status:"fail"}}}),/通过/);
  assert.throws(()=>buildDouyinCopy({...input,videoBytes:10000}),/视频大小/);
  assert.throws(()=>buildDouyinCopy({...input,title:"另起一行\n标题"}),/单行标题/);
  assert.doesNotThrow(()=>buildDouyinCopy({...input,title:"新".repeat(30)}));
  assert.throws(()=>buildDouyinCopy({...input,title:"新".repeat(31)}),/30 字/);
  assert.throws(()=>buildDouyinCopy({...input,tags:["AI","＃AI","ai"]}),/不重复/);
  assert.throws(()=>buildDouyinCopy({...input,tags:["a","b","c","d","e","f"]}),/1 至 5/);
});
