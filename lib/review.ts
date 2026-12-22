import {z} from "zod";
import {checkSchema, dateSchema, quoteKey, type Edition, type TradePlan} from "./edition.ts";

export const reviewStart = "2026-12-22";
export const checkpoints = [5,20,60] as const;
export const statusText = { waiting:"仍在等", met:"条件满足", void:"已撤回", expired:"已到期", unknown:"待复核" };
const point = z.object({
  step:z.union([z.literal(0),z.literal(5),z.literal(20),z.literal(60)]),
  date:dateSchema, stock:z.number().finite().positive(), index:z.number().finite().positive(),
}).strict();
export const rowSchema = checkSchema.omit({source:true,reason:true}).extend({
  reason:z.string().max(140), source:checkSchema.shape.source.optional(),
  trigger:z.string().min(1).max(260), invalidation:z.string().min(1).max(240),
  updated:dateSchema, benchmark:z.string().min(1).max(30),
  points:z.array(point).max(4),
}).strict();
export const bookSchema = z.object({
  date:dateSchema, asOf:z.string().datetime(), rows:z.array(rowSchema).max(900)
}).strict().superRefine((book,ctx)=>{
  const seen=new Set<string>();
  for(const row of book.rows) {
    const key=reviewKey(row);
    const invalid=row.points.some((p,i,a)=>p.date>book.date || p.step!==[0,...checkpoints][i] ||
      (i===0 ? p.date!==row.metOn : p.date<=a[i-1].date));
    if (invalid || seen.has(key) || row.since>row.updated || row.updated>book.date ||
      (row.status==="met")!==!!row.metOn || (row.status!=="met" && row.points.length) ||
      (row.metOn && (row.metOn<row.since || row.metOn>row.updated))) {
      ctx.addIssue({code:"custom",message:"复盘标识、日期或行情窗口错误："+key});
    }
    seen.add(key);
  }
});
export type ReviewBook=z.infer<typeof bookSchema>;
export type Row=ReviewBook["rows"][number];
export const reviewKey=(r:Pick<Row,"since"|"ticker"|"action">)=>[r.since,quoteKey(r.ticker),r.action].join("/");
export const benchmarkFor=(t:TradePlan["ticker"])=>t.market==="US"?"IXIC":t.market==="HK"?"HSI":
  t.market==="CN"?(/^[569]/.test(t.symbol)?"000001":"399001"):"";
export function benchmarkName(code:string){
  return ({IXIC:"纳斯达克综合",HSI:"恒生指数","000001":"上证指数","399001":"深证成指"} as Record<string,string>)[code] ?? code;
}
export function quoteUrls(row:Row){
  const {symbol,market}=row.ticker;
  const sym=market==="CN"?symbol+(row.benchmark==="000001"?".SS":".SZ"):
    market==="HK"?String(Number(symbol)).padStart(4,"0")+".HK":symbol;
  const idx=market==="CN"?row.benchmark+(row.benchmark==="000001"?".SS":".SZ"):"^"+row.benchmark;
  return [sym,idx].map(s=>"https://finance.yahoo.com/quote/"+encodeURIComponent(s)+"/history/");
}
export function outcome(row:Row,step:typeof checkpoints[number]){
  const base=row.points[0], p=row.points.find(p=>p.step===step);
  if(row.status!=="met" || !p || !base) return null;
  const stock=(p.stock/base.stock-1)*100, index=(p.index/base.index-1)*100;
  return {date:p.date,stock,index,delta:stock-index};
}

// One row per hypothesis. Checks update the evidence, never the original rule or observed prices.
export function rollBook(issue:Edition, previous:Edition, old?:ReviewBook):ReviewBook {
  if(!issue.desk || previous.date>=issue.date) throw Error("复盘缺少本期或上期");
  if(previous.date>=reviewStart && (!old || old.date!==previous.date || old.asOf!==previous.asOf))
    throw Error("复盘与上一期不一致，请先同步 main");
  const rows=new Map<string,Row>();
  for(const row of old?.rows??[]) {
    const age=Date.parse(issue.date)-Date.parse(row.updated);
    if(age>120*86400000 && (["void","expired"].includes(row.status)||row.points.length===4))continue;
    rows.set(reviewKey(row),structuredClone(row));
  }
  function add(p:TradePlan, date:string) {
    if(p.since){
      const original=rows.get(reviewKey({...p,since:p.since}));
      if(!original || ["void","expired"].includes(original.status))throw Error("延续计划缺少有效原记录："+p.ticker.symbol);
      return;
    }
    const benchmark=benchmarkFor(p.ticker);
    if(!benchmark)throw Error("复盘缺少市场基准");
    const row:Row={since:date,ticker:p.ticker,action:p.action,trigger:p.trigger,invalidation:p.invalidation,
      updated:date,status:"waiting",reason:"等待首次复核。",benchmark,points:[]};
    rows.set(reviewKey(row),row);
  }
  if(!old) previous.tradePlans.forEach(p=>add(p,previous.date));
  const seen=new Set<string>();
  for(const check of issue.desk.checks) {
    const key=reviewKey(check), row=rows.get(key);
    if(!row||seen.has(key)||!["waiting","unknown"].includes(row.status)) throw Error("复核没有原条件、重复或已结束："+key);
    if(check.status==="met" && check.metOn && check.since===previous.date) {
      const oldQuote=previous.marketSnapshot?.stocks.find(q=>quoteKey(q)===quoteKey(row.ticker));
      if(oldQuote && check.metOn<=oldQuote.tradeDate) throw Error("不得用已知行情事后触发："+key);
    }
    seen.add(key);
    Object.assign(row,{status:check.status,updated:issue.date,reason:check.reason,metOn:check.metOn,source:check.source});
  }
  for(const row of rows.values()){
    if(["waiting","unknown"].includes(row.status) && !seen.has(reviewKey(row))){
      if(row.updated===previous.date && row.since===previous.date)
        throw Error("请复核上期新增条件："+reviewKey(row));
      if(Date.parse(issue.date)-Date.parse(row.updated)>=7*86400000)throw Error("本周需复核："+reviewKey(row));
    }
  }
  issue.tradePlans.forEach(p=>add(p,issue.date));
  return bookSchema.parse({date:issue.date,asOf:issue.asOf,rows:[...rows.values()]});
}
