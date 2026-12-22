import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {publishSchema} from "../lib/reader.ts";
import {bookSchema,rollBook,outcome} from "../lib/review.ts";
import {makeReview,fillPoints} from "./reviews.mjs";
import {verifyLive,releaseDelay} from "./check-live.mjs";
import {valuationStats,comparison,readHoldings,companies} from "../lib/focus.ts";
import {defaultNewsFilters,findStories,orderedNews,writeNewsQuery,readNewsQuery} from "../lib/news-filter.ts";
const file=path=>JSON.parse(readFileSync(new URL("../public/"+path+".json",import.meta.url),"utf8"));
const day="2026-12-22";
const issue=()=>file("editions/"+day);
const previous=()=>file("editions/2026-12-21");
const ledger=()=>bookSchema.parse(file("reviews/"+day));
const json=x=>JSON.parse(JSON.stringify(x));

test("backward compatibility and provenance checks for every new issue",()=>{
  assert(publishSchema.safeParse(previous()).success);
  assert(publishSchema.safeParse(issue()).success);
  for(const change of [
    d=>delete d.news[2].grade,
    d=>d.news[2].grade="C",
    d=>d.desk.focus.reverse(),
    d=>d.desk.focus[0].ticker.market="CN",
    d=>d.desk.focus[0].benchmark="HSI",
    d=>d.desk.focus[0].valuation.session="2026-12-18",
    d=>d.desk.focus[0].valuation.high52=1,
    d=>d.desk.focus[1].valuation.sources=[],
    d=>d.desk.checks[1].metOn=day,
    d=>d.marketSnapshot.stocks[0].history[3].tradeDate=day,
    d=>d.marketSnapshot.stocks[0].history[4].close=0.1,
    d=>delete d.marketSnapshot,
    d=>d.desk.flows.date="2026-12-23",
    d=>d.desk.holdings=["X"],
  ]){
    const d=issue();change(d);
    assert(!publishSchema.safeParse(d).success,change.toString());
  }
  const d=issue();delete d.desk.focus[1].valuation;d.desk.focus[1].gap="没有同日口径";
  assert(publishSchema.safeParse(d).success);
});
test("valuation uses matching session, sparse IPO history is not zero, no mismatched peer change",()=>{
  const d=issue(),[n,a]=d.desk.focus;
  const q=d.marketSnapshot.stocks[0],qa=d.marketSnapshot.stocks.find(x=>x.symbol==="ANT");
  const result=valuationStats(q,n.valuation);
  assert.equal(result.percentile,0);
  assert.equal(result.drawdown.toFixed(2),"-41.88");
  assert.equal(valuationStats(qa,a.valuation).percentile,null);
  assert.equal(valuationStats({...q,tradeDate:"2026-12-18"},n.valuation),null);
  assert.equal(comparison(d,n,q).delta,0.83);
  d.marketSnapshot.indices.find(i=>i.symbol==="SOX").tradeDate="2026-12-18";
  assert.equal(comparison(d,n,q).delta,null);
  assert(!comparison(d,a,qa).stock);
});
test("local selections are separate from star filters, sanitized and never put in URL",()=>{
  const t=companies(issue())[0];
  assert.deepEqual(readHoldings(JSON.stringify([{...t,cost:30,units:200},t,{symbol:"bad"}])),[t]);
  assert.deepEqual(readHoldings("oops"),[]);
  const p=new URLSearchParams(),f={...defaultNewsFilters,grade:"C",watchedOnly:true};
  writeNewsQuery(p,f,"issue","cards");
  assert.equal(p.toString(),"grade=C");
  assert.equal(readNewsQuery(p).filters.grade,"C");
  assert.equal(findStories([issue()],f,new Set(["US:NVDA"])).length,1);
  assert.equal(orderedNews(issue()).map(n=>n.grade).join(""),"SAAAAABBBC");
});
test("review is derived from immutable previous plans, never inferred from a price or guessed",async()=>{
  const a=issue(),b=previous();
  const book=await makeReview(a,b);
  assert.deepEqual(json(book),json(ledger()));
  assert.equal(book.rows.filter(r=>r.status==="met").length,1);
  assert.equal(book.rows.find(r=>r.status==="met").trigger,b.tradePlans[0].trigger);
  assert.equal(book.rows.filter(r=>r.ticker.symbol==="GOOGL").length,1);
  assert.equal(outcome(book.rows[0],5),null);
  for(const change of [
    d=>d.desk.checks.pop(),
    d=>d.desk.checks.push(d.desk.checks[0]),
    d=>d.desk.checks[0].action="long",
    d=>d.desk.checks[0].metOn="2026-12-18",
    d=>d.tradePlans[0].since=b.date,
  ]){const d=issue();change(d);assert.throws(()=>rollBook(d,b));}
});
test("5/20/60 sessions: use actual dated closes, not calendar days or forward fills",()=>{
  const r=ledger().rows[0];r.points=[];
  const m=new Map(),s=new Map();
  let t=Date.parse(r.metOn);
  for(let i=0;i<=60;t+=86400000){
    if([0,6].includes(new Date(t).getUTCDay()))continue;
    const d=new Date(t).toISOString().slice(0,10);m.set(d,100+i);s.set(d,100+2*i);i++;
  }
  const fifth=[...s.keys()][5];s.delete(fifth);
  fillPoints(r,s,m);assert.equal(r.points.length,1);assert.equal(outcome(r,5),null);
  s.set(fifth,110);
  const withGap=new Map(m);withGap.delete(fifth);fillPoints(r,s,withGap);
  assert.equal(r.points.length,1,"missing session must not shift the window");
  fillPoints(r,s,m);assert.equal(r.points.length,4);
  assert.equal(outcome(r,5).date,"2026-12-28");
  assert.equal(outcome(r,20).delta.toFixed(1),"20.0");
  assert.equal(outcome(r,60).stock.toFixed(1),"120.0");
  assert.equal(outcome({...r,status:"waiting"},5),null);
  const book=ledger(); book.rows[0]=r;
  assert(!bookSchema.safeParse(book).success,"future results cannot be published early");
});
test("next-day roll keeps price anchors and deduplicates carried plans, requires a weekly check",async()=>{
  const d=issue(),book=ledger();
  const next={...d,date:"2026-12-23",asOf:"2026-12-22T22:30:00.000Z",tradePlans:[],desk:{...d.desk,checks:[{
    since:d.date,ticker:d.tradePlans[0].ticker,action:"add",status:"waiting",reason:"尚无新财报",source:d.tradePlans[0].sources[0]
  }]}};
  const out=await makeReview(next,d,book);
  assert.deepEqual(out.rows[0],book.rows[0]);
  assert.throws(()=>rollBook({...next,date:"2026-12-30"},d,book),/本周需复核/);
  assert.throws(()=>rollBook(next,d),/上一期/);
});
test("morning gate uses Beijing dates, no backdating; verify full live index, article and review",async()=>{
  assert.equal(releaseDelay(day,Date.parse(day+"T06:58:00+08:00")),45000);
  assert.equal(releaseDelay(day,Date.parse(day+"T07:10:00+08:00")),0);
  assert.throws(()=>releaseDelay(day,Date.parse(day+"T00:00:00+09:00")));
  const d=publishSchema.parse(issue()),b=ledger();
  const load=async url=>new Response(url.includes("?date=")?'<div id="app"></div>':
    JSON.stringify(url.includes("/reviews/")?b:url.endsWith("index.json")?{dates:[day]}:d));
  assert((await verifyLive(day,d,b,load)).url.endsWith(day));
  await assert.rejects(verifyLive(day,{...d,headline:"过期"},b,load));
  await assert.rejects(verifyLive(day,d,b,async url=>url.includes("index.json")?new Response('{"dates":[]}'):load(url)));
  await assert.rejects(verifyLive(day,d,b,async()=>new Response("",{status:404})));
});
