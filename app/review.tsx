import React, {useEffect,useState} from "react";
import { tradeLabel, type Edition } from "../lib/edition";
import { benchmarkName, bookSchema, checkpoints, statusText, outcome, reviewKey, quoteUrls, type Row, type ReviewBook } from "../lib/review";
import { Change, Icon, shortDate, SourceLink } from "./shared";

function TrackStats({rows}:{rows:Row[]}){
  if(!rows.length) return null;
  return <div className="review-stats">{checkpoints.map(step=>{
    const eligible=rows.flatMap(row=>{const result=outcome(row,step);return result?[result]:[];});
    return <span key={step}>{step} 日 · {eligible.length?
      "跑赢基准 "+eligible.filter(o=>o.delta>0).length+" / "+eligible.length:"尚无可比样本"}</span>;
  })}</div>;
}
function RecordLine({r}:{r:Row}){
  const base=r.points[0];
  const [stockUrl,indexUrl]=quoteUrls(r);
  return <details className="record">
    <summary><span><b>{r.ticker.name}</b> {r.ticker.symbol}</span>
      <span>{shortDate(r.since)} · {tradeLabel[r.action]}条件</span>
      <span className={"check-state "+r.status}>{statusText[r.status]}</span><Icon name="chevron" size={16}/></summary>
    <div className="record-body">
      <p><b>{shortDate(r.updated)} 复核　</b>{r.reason}</p>
      <p><b>原条件　</b>{r.trigger}</p>
      <p><b>失效条件　</b>{r.invalidation}</p>
      {r.status==="met"&&<>
        <p><b>观察起点　</b>{r.metOn} {base?"收盘 "+base.stock+"，"+benchmarkName(r.benchmark)+" "+base.index:"收盘待核实"}</p>
        <div className="return-grid">{checkpoints.map(step=>{
          const o=outcome(r,step);
          return <div key={step}><small>第 {step} 交易日</small>
            {o?<><Change pct={o.stock}/><small>基准 {o.index.toFixed(2)}%</small><small>相差 {o.delta>0?"+":""}{o.delta.toFixed(2)} 个百分点</small><small>{o.date}</small></>:<span>待数据</span>}
          </div>;
        })}</div>
        <p className="research-date">按触发日常规收盘起算，比较股价和基准的价格涨跌，不含分红、费用或实际交易。减持与做空也显示标的本身的涨跌。</p>
      </>}
      <div className="sources">
        <a className="source" href={"?date="+r.since+"#plan-"+r.ticker.market+"-"+r.ticker.symbol}>查看原期建议 <Icon name="arrow" size={13}/></a>
        {r.source&&<SourceLink source={r.source}/>}
        {r.metOn&&<><SourceLink source={{url:stockUrl,label:"历史价格"}}/><SourceLink source={{url:indexUrl,label:"基准行情"}}/></>}
      </div>
    </div>
  </details>;
}

export function Reviews({issue}:{issue:Edition}){
  const [data,set]=useState<ReviewBook|null>(null);
  const [failed,fail]=useState(false);
  const [counter,retry]=useState(0);
  const [filter,select]=useState("week");
  const [expanded,show]=useState(false);
  useEffect(()=>{
    const request=new AbortController();
    const timer=setTimeout(()=>request.abort(),12000);
    let ignore=false;
    fail(false);
    fetch("./reviews/"+issue.date+".json",{cache:"no-cache",signal:request.signal})
      .then(r=>{if(!r.ok)throw Error("review");return r.json();})
      .then(raw=>{
        const b=bookSchema.parse(raw);
        if(b.date!==issue.date||b.asOf!==issue.asOf)throw Error("version");
        if(!ignore)set(b);
      }).catch(()=>{if(!ignore)fail(true);}).finally(()=>clearTimeout(timer));
    return ()=>{ignore=true;clearTimeout(timer);request.abort();};
  },[issue.date,issue.asOf,counter]);
  const rows=data?.rows.filter(r=>r.since<issue.date)??[];
  const recent=rows.filter(r=>Date.parse(issue.date)-Date.parse(r.updated)<7*86400000);
  const met=rows.filter(r=>r.status==="met");
  const current=filter==="met"?met:filter==="all"?rows:recent;
  const meetings=current.filter(r=>r.status==="met");
  const waiting=current.filter(r=>r.status==="waiting"||r.status==="unknown");
  const status=issue.desk?.checks.find(r=>r.status==="met")??issue.desk?.checks[0];
  return <section className="review panel" id="review" aria-label="建议复盘">
    <div className="panel-title"><h2><Icon name="refresh" size={21}/>建议复盘</h2>
      <button type="button" className="desk-link" aria-expanded={expanded} onClick={()=>show(!expanded)}>{expanded?"收起":"看复盘记录"} <Icon name="chevron" size={15}/></button>
    </div>
    {failed?<p className="panel-empty">复盘记录读取失败，未计入统计。 <button className="inline-action" onClick={()=>retry(counter+1)}>重试</button></p>:!data?<p className="panel-empty">正在读取历史条件…</p>:<>
      {status&&<p className="review-summary"><strong>{status.ticker.symbol} · {statusText[status.status]}</strong>　{status.reason}</p>}
      {expanded&&<div className="desk-switch" role="group" aria-label="复盘范围">{[["week","近 7 天复核"],["met","已满足"],["all","全部记录"]].map(([id,label])=><button key={id} type="button" aria-pressed={filter===id} onClick={()=>select(id)}>{label}</button>)}</div>}
      <div className="review-counts"><span>{filter==="week"?"近 7 天":filter==="all"?"全部记录":"只看满足"}</span><b>{meetings.length} 项满足</b><span>{waiting.length} 项待确认</span><span>{current.length-meetings.length-waiting.length} 项撤回或到期</span></div>
      {expanded&&<div className="review-records">
        <p className="research-date">从 12 月 21 日的计划开始，延续同一条件只计一次。按最近复核日筛选。仅统计已满足的条件，比较触发后股价与指数的涨跌，不是策略胜率。缺数不估算。</p>
        <TrackStats rows={meetings}/>
        {current.length?[...current].sort((a,b)=>b.updated.localeCompare(a.updated)).map(r=><RecordLine key={reviewKey(r)} r={r}/>):<p>这个范围暂无复核记录。</p>}
      </div>}
    </>}
  </section>;
}
