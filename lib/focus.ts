import { quoteKey, type Edition, type Focus, type StockQuote } from "./edition.ts";
import { readWatchlist,type Ticker } from "./news-filter.ts";

export const holdingKey = "ai-stock-brief.holdings.v1";
export const readHoldings=(raw:string|null)=>readWatchlist(raw).slice(0,24);
export const shiftsText={better:"增强",flat:"未变",worse:"减弱",unknown:"待验证"};
export const gradeText={S:"关键变化",A:"业绩跟踪",B:"行业动态",C:"前沿技术"};
export function valuationStats(quote:StockQuote,v:NonNullable<Focus["valuation"]>){
  if(quote.tradeDate!==v.session) return null;
  const n=v.forwardHistory.length;
  const below=v.forwardPE==null ? 0 : v.forwardHistory.filter(r=>r.value<v.forwardPE!).length;
  return {
    drawdown:v.high52 && v.high52>=quote.close ? (quote.close/v.high52-1)*100 : null,
    percentile:n>=3 && v.forwardPE!=null?100*below/n:null,below,n
  };
}
export function companies(issue:Edition,other:Ticker[]=[]){
  const all=[...(issue.desk?.focus.map(f=>f.ticker)??[]), ...issue.tradePlans.map(p=>p.ticker),
    ...issue.news.flatMap(n=>n.tickers), ...other];
  const result=new Map<string,Ticker>();
  for(const t of all) if(!result.has(quoteKey(t)))result.set(quoteKey(t),t);
  return [...result.values()];
}
export function comparison(issue:Edition, focus:Focus, quote:StockQuote) {
  const snapshot=issue.marketSnapshot;
  const ix=snapshot?.indices.find(q=>q.symbol===focus.benchmark&&q.market===quote.market&&q.tradeDate===quote.tradeDate);
  const peer=focus.peer;
  const stock=peer && snapshot?.stocks.find(q=>quoteKey(q)===quoteKey(peer)&&q.tradeDate===quote.tradeDate);
  const broad=snapshot?.indices.find(q=>q.market===quote.market && q.symbol==="SPX"&& q.tradeDate===quote.tradeDate && q!==ix);
  return {ix,stock,broad,delta:ix?Number((quote.changePct-ix.changePct).toFixed(2)):null};
}
