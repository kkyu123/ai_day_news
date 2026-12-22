import React, { useEffect, useRef, useState } from "react";
import { quoteKey, marketLabel, type Edition, type Focus, type StockQuote, type TradePlan } from "../lib/edition";
import { readWatchlist, watchStorageKey, type Ticker } from "../lib/news-filter";
import { shiftsText, comparison, holdingKey, readHoldings, companies, valuationStats } from "../lib/focus";
import { ClosingPrice, Icon, shortDate, SourceLink, SymbolMark, Change, number } from "./shared";
import { Sparkline } from "./brief-panels";
import { Words } from "./words";

export function usePositions() {
  const [items,setItems]=useState<Ticker[]>(()=>{
    try { return readHoldings(localStorage.getItem(holdingKey)); } catch { return []; }
  });
  const [temporary,setTemporary]=useState(false);
  useEffect(()=>{
    const sync=(e:StorageEvent)=>{
      if(e.key===holdingKey || e.key===null)setItems(readHoldings(e.newValue));
    };
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[]);
  function save(list:Ticker[]){
    const clean=readHoldings(JSON.stringify(list));
    setItems(clean);
    try{
      if(clean.length)localStorage.setItem(holdingKey,JSON.stringify(clean));
      else localStorage.removeItem(holdingKey);
      setTemporary(false);
    }catch { setTemporary(true); }
  }
  return {items,temporary,save};
}

function Sheet({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog className="stock-sheet" ref={ref} aria-label={title}
    onCancel={close} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <div>
      <header><h2>{title}</h2><button type="button" onClick={close} aria-label="关闭面板">×</button></header>
      {children}
    </div>
  </dialog>;
}

type Positions=ReturnType<typeof usePositions>;
function Picker({issue,positions,close,apply}:{issue:Edition;positions:Positions;close:()=>void;apply:(list:Ticker[])=>void}){
  const [query,setQuery]=useState("");
  const [list,setList]=useState(positions.items);
  let watch:Ticker[]=[];
  try{watch=readWatchlist(localStorage.getItem(watchStorageKey));}catch{/* no persistent storage */}
  const all=companies(issue,[...positions.items,...watch]);
  const matches=all.filter(t=>(t.symbol+t.name).toLowerCase().includes(query.trim().toLowerCase()));
  return <Sheet title="管理我的持仓" close={close}>
    <div className="pick-body">
      <p>从本期股票和星标自选里选择。只在此浏览器保存名称和代码，不填写金额和成本。与星标自选分开管理。</p>
      <label className="pick-search"><Icon name="list"/><input value={query} onChange={e=>setQuery(e.target.value)} autoComplete="off" placeholder="搜索股票名称或代码" aria-label="查找持仓股票"/></label>
      <div className="pick-list">
        {matches.map(t=>{
          const k=quoteKey(t),checked=list.some(i=>quoteKey(i)===k);
          return <label key={k}><input type="checkbox" checked={checked} disabled={!checked&&list.length>=24}
            onChange={()=>setList(checked?list.filter(i=>quoteKey(i)!==k):[...list,t])}/>
            <span>{t.name}</span><small>{t.symbol} · {marketLabel[t.market]}</small></label>;
        })}
        {!matches.length&&<p>没有匹配项。可到往期新闻中给股票加星，再回来选择。</p>}
      </div>
    </div>
    <footer><button type="button" onClick={()=>setList([])}>清空选择</button><button className="primary-action" type="button" onClick={()=>apply(list)}>保存到本机 · {list.length} / 24</button></footer>
  </Sheet>;
}
const tabs=["涨跌拆解","估值体检","长期逻辑"];
function Valuation({f,quote}:{f:Focus;quote:StockQuote}){
  const v=f.valuation;
  const stats=v&&valuationStats(quote,v);
  if(!v || !stats)return <p>{f.gap || "本期没有同日估值，暂不判断贵或便宜。"}</p>;
  const fmt=(n:number|null,suffix:string)=>n===null?"暂无数据":number.format(Number(n.toFixed(2)))+suffix;
  const rows=[
    ["远期市盈率",fmt(v.forwardPE," 倍"),"股价 ÷ 预期每股盈利"],
    ["市销率",fmt(v.ps," 倍"),"市值 ÷ 近四季收入"],
    ["单季营收同比",fmt(v.growth,"%"),"和上年同期比"],
    ["近四季毛利率",fmt(v.margin,"%"),"毛利 ÷ 营业收入"],
    ["近四季自由现金流",fmt(v.fcf," 亿美元"),"经营现金流减资本开支"],
    ["距 52 周高点",fmt(stats.drawdown,"%"),v.high52?"盘中高点 "+fmt(v.high52," 美元"):"缺可核实高点"],
  ];
  return <>
    <p className="focus-take">{v.takeaway}</p>
    <p className="research-date">估值基于 {v.session} 收盘 · 财务期末 {v.period}</p>
    <dl className="val-grid">{rows.map(([k,x,h])=><div key={k}><dt>{k}</dt><dd>{x}</dd><small>{h}</small></div>)}</dl>
    <h3>和自己的历史比</h3>
    {stats.percentile===null?<p>远期市盈率或历史样本不足，不计算估值分位。暂无数据不等于零。</p>:<>
      <p>过去 {stats.n} 个财年末，有 {stats.below} 次远期市盈率比现在低。样本分位约 {Math.round(stats.percentile)}%，只比较这些年末，非逐日排名。</p>
      <div className="val-compare">
      {[...v.forwardHistory,{year:0,value:v.forwardPE!}].map(p=><div key={p.year}><span>{p.year||"本期"}</span>
        <i style={{width:(p.value/Math.max(v.forwardPE!,...v.forwardHistory.map(h=>h.value))*100)+"%"}}/><b>{p.value.toFixed(2)} 倍</b></div>)}
      </div>
    </>}
    <p className="research-date">远期盈利是预测值。52 周内上市的股票使用上市以来高点，回撤按收盘价除以高点再减 1。</p>
    <div className="sources">{v.sources.map(s=><SourceLink key={s.url} source={s}/>)}</div>
  </>;
}

function Research({issue,f,quote,initialTab,close}:{issue:Edition;f:Focus;quote:StockQuote;initialTab:number;close:()=>void}){
  const [tab,setTab]=useState(initialTab);
  const {ix,stock,broad,delta}=comparison(issue,f,quote);
  const prices=[{...quote,name:f.ticker.name},...ix?[ix]:[],...broad?[broad]:[],...stock?[{...stock,name:f.peer!.name}]:[]];
  return <Sheet title={f.ticker.name+" · "+f.ticker.symbol} close={close}>
    <div className="research-tabs" role="group" aria-label="研究角度">
      {tabs.map((x,i)=><button type="button" key={x} aria-pressed={tab===i} onClick={()=>setTab(i)}>{x}</button>)}
    </div>
    <div className="research-body" key={tab}>
      {tab===0&&<>
        <p className="focus-take">{f.movement}</p>
        <h3>{quote.tradeDate} 常规收盘</h3>
        <div className="compare-moves">{prices.map(p=><a key={p.symbol} href={p.source.url} target="_blank" rel="noopener noreferrer">
          <span>{p.name}<Icon name="arrow" size={13}/></span><span>{number.format(p.close)}</span><Change pct={p.changePct}/>
        </a>)}</div>
        {ix&&delta!==null&&<p className="research-date">相对{ix.name}：{delta>0?"+":""}{delta.toFixed(2)} 个百分点。相对表现只作对照，不代表因果。</p>}
        {quote.history&&<><h3>最近 5 个交易日 · 美元</h3><div className="five-sessions">{quote.history.map(p=><div key={p.tradeDate}><small>{shortDate(p.tradeDate)}</small><b>{number.format(p.close)}</b></div>)}</div></>}
      </>}
      {tab===1 ? <Valuation f={f} quote={quote}/> : <>
        {tab===2&&<>
          <p className="focus-take">长期判断{shiftsText[f.outlook]} · {f.headline}</p>
          <div className="thesis">{f.axes.map((a,i)=><div key={i}><h3>{a.label}<span className={"shift "+a.shift}>{shiftsText[a.shift]}</span></h3><p>{a.note}</p></div>)}</div>
        </>}
        <h3>什么会改变判断</h3><p>{f.risk}</p><h3>下次核对</h3><p>{f.next}</p>
        <div className="sources">{f.sources.map(s=><SourceLink key={s.url} source={s}/>)}</div>
      </>}
    </div>
  </Sheet>;
}
export function FocusDesk({issue,positions,archived,onPlan,onRead}:{
  issue:Edition;positions:Positions;archived:boolean;onPlan:(p:TradePlan)=>void;onRead:(id:string)=>void;
}){
  const [manage,setManage]=useState(false);
  const [mine,setMine]=useState(true);
  const [research,setResearch]=useState<{key:string;tab:number}>();
  const rows=issue.desk?.focus??[];
  const selected=rows.find(r=>quoteKey(r.ticker)===research?.key);
  const stocks=issue.marketSnapshot?.stocks;
  const lookup=(t:Ticker)=>stocks?.find(q=>quoteKey(q)===quoteKey(t));
  const active=selected&&lookup(selected.ticker);
  const personal=mine && positions.items.length>0;
  const display=personal?positions.items:rows.map(f=>f.ticker);
  if(!issue.desk&&!positions.items.length)return null;
  return <section id="focus" className="focus-desk" aria-label="个股跟踪">
    <div className="focus-heading">
      <div><h2>{personal?"我的持仓":"重点跟踪"}</h2><span>{archived?"历史快照 · "+issue.date:"常规收盘 · 近 5 日走势"}</span></div>
      <div>{positions.items.length>0&&rows.length>0&&<button className="desk-link" type="button" onClick={()=>setMine(!mine)}>{personal?"看重点跟踪":"看我的持仓"}</button>}
      <button className="positions-button" type="button" onClick={()=>setManage(true)}><Icon name="filter" size={16}/>管理持仓</button></div>
    </div>
    {positions.temporary&&<p className="read-warning">浏览器未允许保存，持仓选择只保留到刷新前。</p>}
    {personal&&<p className="local-note">只在本机显示 · 没有本期数据的股票不沿用旧价。</p>}
    <div className="focus-pair">
      {display.map(t=>{
        const key=quoteKey(t),quote=lookup(t),focus=rows.find(r=>quoteKey(r.ticker)===key);
        const plan=issue.tradePlans.find(p=>quoteKey(p.ticker)===key);
        const story=issue.news.find(n=>n.tickers.some(x=>quoteKey(x)===key));
        const v=focus?.valuation;
        const stance=focus?.stance??plan?.guide?.holding.label;
        return <article key={key} className={"spotlight panel "+(t.symbol==="ANT"?"apricot":"ocean")}>
          <header><span className="identity"><SymbolMark ticker={t}/><span><b>{t.name}</b><small>{t.symbol} · {marketLabel[t.market]}</small></span></span>
            {stance&&<span className="current-stance">{stance}</span>}</header>
          {quote?<div className="quote-strip">
            <div><ClosingPrice quote={quote}/><time dateTime={quote.tradeDate}>{quote.tradeDate} 收盘</time></div>
            <Sparkline history={quote.history}/>
          </div>:<p className="no-close">本期暂无可核实收盘</p>}
          <p className="spot-line"><Words>{focus?.headline??plan?.guide?.holding.reason??story?.title??"本期暂无已核实的重大变化。"}</Words></p>
          {focus&&<div className="short-long"><span><small>短期</small>{focus.short}</span><span><small>长期</small>判断{shiftsText[focus.outlook]}</span></div>}
          <div className="spot-tools">
            {focus&&quote&&tabs.map((label,i)=><button key={i} type="button" onClick={()=>setResearch({key,tab:i})}
              aria-label={t.symbol+" "+label}>{i===1&&v?(v.forwardPE?"远期市盈率 "+v.forwardPE+"×":v.ps?"市销率 "+v.ps+"×":label):label}<Icon name="next" size={14}/></button>)}
            {!focus&&plan&&<button type="button" onClick={()=>onPlan(plan)}>查看持有建议 <Icon name="next"/></button>}
            {!focus&&story&&<button type="button" onClick={()=>onRead(story.id)}>读相关新闻 <Icon name="next"/></button>}
          </div>
        </article>;
      })}
    </div>
    {manage&&<Picker issue={issue} positions={positions} close={()=>setManage(false)} apply={list=>{positions.save(list);setMine(true);setManage(false);}}/>}
    {research&&selected&&active&&<Research issue={issue} quote={active} f={selected} initialTab={research.tab} close={()=>setResearch(undefined)}/>}
  </section>;
}
