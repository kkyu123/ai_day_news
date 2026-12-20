import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { editionSchema } from "../lib/edition.ts";
import { currentView, planId, planState, publishSchema } from "../lib/reader.ts";
import { defaultNewsFilters, findStories } from "../lib/news-filter.ts";
import { parseEastmoneyClose, parseUsClose } from "./capture-market.mjs";

const issue = date => JSON.parse(readFileSync(new URL("../public/editions/" + date + ".json", import.meta.url), "utf8"));
const fresh = () => issue("2026-12-20");

test("two perspectives are editorial and never inferred from the price or a future action", () => {
  const ed = publishSchema.parse(fresh());
  const plan = ed.tradePlans.find(p => p.action === "reduce");
  assert.ok(plan);
  assert.equal(currentView(plan,"entry").label,plan.guide.entry.label);
  assert.notEqual(currentView(plan,"entry").label,currentView(plan,"holding").label);
  assert.equal(currentView({ ...plan, action:"long" },"holding").label,plan.guide.holding.label);
  assert.equal(planState(plan),"条件未确认");
  assert.equal(planState({ ...plan, state:"review" }),"需再核实");
  assert.equal(planId(plan),"plan-" + plan.ticker.market + "-" + plan.ticker.symbol);
});

test("older editions stay readable; empty evidence never generates a recommendation", () => {
  const old = publishSchema.parse(issue("2026-11-28"));
  assert.ok(old.tradePlans.length);
  for (const plan of old.tradePlans) {
    assert.ok(["先复核","等条件"].includes(currentView(plan,"entry").label));
  }
  const empty = {...fresh(), news:[], recommendations:[], tradePlans:[], note:"本期没有经核实的新事件。"};
  assert.equal(publishSchema.parse(empty).tradePlans.length,0);
  assert.equal(publishSchema.safeParse({...empty,tradePlans:fresh().tradePlans}).success,false);
});

test("new publications need concise facts, stages, two perspectives and conditional language", () => {
  for (const change of [
    e => delete e.news[1].stage,
    e => e.news[1].why = "占".repeat(89),
    e => delete e.tradePlans[0].guide,
    e => delete e.tradePlans[0].guide.entryCheck,
    e => e.tradePlans[1].guide.entry.label = "立即买入",
    e => e.tradePlans[0].guide.entry.label = "继续持有",
    e => e.tradePlans[0].guide.holding = e.tradePlans[0].guide.entry,
    e => e.tradePlans.find(p => p.action === "short").risk = "注意波动",
  ]) {
    const e=fresh(); change(e);
    assert.equal(publishSchema.safeParse(e).success,false);
  }
});

test("guides match a story, market and symbol within the issue; HK aliases do not duplicate", () => {
  const e=fresh();
  const hk=e.tradePlans.find(p=>p.ticker.market==="HK");
  hk.ticker.symbol=String(Number(hk.ticker.symbol));
  assert.ok(publishSchema.safeParse(e).success);
  e.tradePlans.push({...hk,ticker:{...hk.ticker,symbol:hk.ticker.symbol.padStart(5,"0")}});
  assert.equal(editionSchema.safeParse(e).success,false);
  e.tradePlans.pop();
  hk.ticker.market="CN";
  assert.equal(editionSchema.safeParse(e).success,false);
  const other=fresh();
  other.tradePlans[0].guide.newsId=other.news[1].id;
  assert.equal(editionSchema.safeParse(other).success,false);
});

test("the plain-language view still finds technical details and follow-up signals",()=>{
  const e=fresh();
  e.news[0].detail="检索细节样例";
  e.news[0].watch="观察信号样例";
  for (const query of ["检索细节样例","观察信号样例"]) {
    assert.deepEqual(findStories([e],{...defaultNewsFilters,query}).map(x=>x.item.id),[e.news[0].id]);
  }
});

test("charts include five dated closes only, in order, with no future/duplicate or fabricated bars",()=>{
  const dates=["2026-12-14","2026-12-15","2026-12-16","2026-12-17","2026-12-18","2026-12-21"];
  const asOf=new Date("2026-12-19T23:00:00Z");
  const us={chart:{result:[{ meta:{symbol:"^IXIC"},timestamp:dates.map(d=>Date.parse(d+"T14:30Z")/1000),
    indicators:{quote:[{close:[100,102,104,101,106,190]}]} }]}};
  const expected=[100,102,104,101,106].map((close,i)=>({tradeDate:dates[i],close}));
  assert.deepEqual(parseUsClose(us,"^IXIC",dates[4],asOf,true).history,expected);
  assert.equal(parseUsClose(us,"^IXIC",dates[4],asOf).history,undefined);
  assert.equal(parseUsClose(us,"^IXIC",dates[3],asOf,true).history,undefined);
  const cn={data:{ code:"000001",klines:expected.map(r=>[r.tradeDate,1,r.close,2].join(",")).reverse()}};
  cn.data.klines.push(cn.data.klines[0]);
  assert.deepEqual(parseEastmoneyClose(cn,"1.000001",dates[4],true).history,expected);
  assert.equal(parseEastmoneyClose(cn,"1.000001",dates[3],true).history,undefined);
  const copy=fresh();
  const idx=copy.marketSnapshot.indices.find(q=>q.history);
  idx.history[4].close+=1;
  assert.equal(editionSchema.safeParse(copy).success,false);
  idx.history[4].close=idx.close;
  idx.history[2].tradeDate=idx.history[1].tradeDate;
  assert.equal(editionSchema.safeParse(copy).success,false);
});
