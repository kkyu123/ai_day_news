import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { editionSchema,quoteKey } from "../lib/edition.ts";
import { rollBook,bookSchema,checkpoints,quoteUrls,reviewStart } from "../lib/review.ts";
import { fetchWithRetry,lastEligibleDate } from "./capture-market.mjs";

const read = f=>JSON.parse(readFileSync(new URL("../public/"+f,import.meta.url),"utf8"));
const symbolFor = url=>decodeURIComponent(url.split("/quote/")[1].split("/")[0]);
const chartURL = symbol=>"https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(symbol)+"?interval=1d&range=1y";
function bars(raw,symbol,market,end) {
  const data=raw?.chart?.result?.[0];
  const map=new Map();
  if(data?.meta?.symbol!==symbol || !data.timestamp) return map;
  const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:market==="US"?"America/New_York":"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"});
  data.timestamp.forEach((t,i)=>{
    const date=fmt.format(t*1000),price=data.indicators?.quote?.[0]?.close?.[i];
    if(date<=end && Number.isFinite(price) && price>0)map.set(date,Number(price.toFixed(4)));
  });
  return map;
}
// Count actual benchmark sessions, never weekend days or editions. A missing close is not a zero.
export function fillPoints(row,stock,index) {
  const dates=[...index.keys()].filter(d=>d>=row.metOn).sort();
  if(row.status!=="met" || dates[0]!==row.metOn) return;
  // A day with a traded stock but no benchmark close could shift every horizon.
  const gap=[...stock.keys()].filter(d=>d>=row.metOn&&!index.has(d)).sort()[0];
  for(const step of [0,...checkpoints]){
    const date=dates[step],s=stock.get(date),b=index.get(date);
    if(!date || (gap && gap<=date) || !(s>0 && b>0))break;
    const saved=row.points.find(x=>x.step===step);
    if(saved){
      if(date!==saved.date || Math.abs(saved.stock-s)>0.011 || Math.abs(saved.index-b)>0.011){
        console.warn("历史价格有修订或拆股，暂停追加："+row.ticker.symbol);break;
      }
    }else row.points.push({step,date,stock:s,index:b});
  }
}
export async function makeReview(issue,previous,book){
  const current=rollBook(issue,previous,book);
  const jobs=new Set();
  const active=current.rows.filter(r=>r.status==="met"&&r.points.length<4);
  for(const row of active) {
    const stock=issue.marketSnapshot?.stocks.find(q=>quoteKey(q)===quoteKey(row.ticker));
    const index=issue.marketSnapshot?.indices.find(q=>q.market===row.ticker.market&&q.symbol===row.benchmark);
    const asOf=new Date(issue.asOf);
    if(row.metOn>lastEligibleDate(asOf,row.ticker.market) || [0,6].includes(new Date(row.metOn).getUTCDay()))throw Error("触发日期晚于常规收盘");
    if(!row.points.length && stock?.tradeDate===row.metOn && index?.tradeDate===row.metOn)
      row.points.push({step:0,date:row.metOn,stock:stock.close,index:index.close});
    if(!row.points.length || Date.parse(issue.date)-Date.parse(row.metOn)>=5*86400000)
      quoteUrls(row).forEach(url=>jobs.add(chartURL(symbolFor(url))));
  }
  if(jobs.size){
    const data=await fetchWithRetry([...jobs].map(url=>({url})));
    for(const row of active){
      const end=lastEligibleDate(new Date(issue.asOf),row.ticker.market);
      const maps=quoteUrls(row).map(url=>{
        const s=symbolFor(url);return bars(data.get(chartURL(s)),s,row.ticker.market,end);
      });
      fillPoints(row,...maps);
    }
  }
  for(const row of active)if(!row.points.length)console.warn("缺少触发日对照，暂不计入："+row.ticker.symbol);
  return bookSchema.parse(current);
}
export function localReview(issue) {
  const date=read("editions/index.json").dates.find(d=>d<issue.date);
  if(!date) throw Error("本机缺上期存档");
  return makeReview(issue,editionSchema.parse(read("editions/"+date+".json")),
    date>=reviewStart ? bookSchema.parse(read("reviews/"+date+".json")):undefined);
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const dates=read("editions/index.json").dates;
  const book=bookSchema.parse(read("reviews/"+dates[0]+".json"));
  console.log(JSON.stringify(book.rows.filter(r=>["waiting","unknown"].includes(r.status)),null,2));
}
