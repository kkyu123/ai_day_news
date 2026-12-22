import React, { useId, useImperativeHandle, useState } from "react";
import {
  marketLabel, quoteKey, tradeActions, tradeLabel,
  type Edition, type MarketSnapshot, type Perspective, type TradeAction, type TradePlan,
} from "../lib/edition";
import { currentView, planId, planState } from "../lib/reader";
import { Change, ClosingPrice, Icon, number, shortDate, SourceLink, SymbolMark } from "./shared";
import { Words } from "./words";

type IndexQuote = MarketSnapshot["indices"][number];

export function Sparkline({ history }: Pick<IndexQuote, "history">) {
  const id = useId();
  if (!history) return null;
  const values = history.map(p => p.close);
  const min = Math.min(...values), spread = Math.max(...values) - min;
  const points = values.map((y, i) => [2 + i * 18, spread === 0 ? 16 : 28 - (y - min) / spread * 24]);
  const end = points.at(-1)!;
  const line = "M" + points.map(pair => pair.join(",")).join(" L");
  const label = history.map(p => shortDate(p.tradeDate) + " 收 " + number.format(p.close)).join("，");
  return <svg className="spark" viewBox="0 0 78 34" role="img" aria-label={"近五个交易日：" + label}>
    <title>{label}</title>
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".2"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
    </linearGradient></defs>
    <path d={line+" V34H2Z"} fill={"url(#"+id+")"}/>
    <path d={line} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round"/>
    <circle cx={end[0]} cy={end[1]} r="2.7" fill="currentColor"/>
  </svg>;
}

export function MarketPanel({ snapshot, flows }: { snapshot?: MarketSnapshot; flows?: NonNullable<Edition["desk"]>["flows"] }) {
  const [all, setAll] = useState(false);
  const indices = snapshot?.indices ?? [];
  const top = ["IXIC", "000001", "HSI"].flatMap(symbol => indices.filter(q => q.symbol === symbol));
  const rest = indices.filter(q => !top.includes(q));
  const hasMore = !!(top.length && rest.length);
  const visible = all || !top.length ? [...top, ...rest] : top;
  return <section className="panel market-panel" id="market" aria-labelledby="market-title">
    <div className="panel-title">
      <h2 id="market-title"><Icon name="signal" size={22}/>大盘速览</h2>
      {visible.length > 0 && <span>常规收盘</span>}
    </div>
    {indices.length > 0 ? <>
      <ul className="index-list">
        {visible.map(quote => <li key={quoteKey(quote)}>
          <a className="index-quote" href={quote.source.url} target="_blank" rel="noopener noreferrer" title={quote.source.label}>
            <span><b>{quote.name}</b><small>{marketLabel[quote.market]} · <time dateTime={quote.tradeDate}>{shortDate(quote.tradeDate)}</time></small></span>
            <Sparkline history={quote.history}/>
            <span><strong>{number.format(quote.close)}</strong><Change pct={quote.changePct}/></span>
          </a>
        </li>)}
      </ul>
      <p className="market-note">{visible.some(q => !!q.history) && "折线：近 5 个交易日收盘 · "}涨跌幅：当日</p>
      {flows&&<div className="index-flow"><h3>资金动向 · {shortDate(flows.date)}</h3><p>{flows.text}</p><SourceLink source={flows.source}/></div>}
      {hasMore && <button type="button" className="more-rows" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? "收起其他指数" : "查看全部 " + indices.length + " 个指数"}<Icon name="chevron" size={16}/>
      </button>}
    </> : <p className="panel-empty">本期没有可核实的收盘数据。</p>}
  </section>;
}

type PlanDeskProps = {
  edition: Edition;
  archived: boolean;
  held: Set<string>;
  onRead: (id: string) => void;
  ref: React.Ref<(plan: TradePlan) => void>;
};

export function PlanDesk({ edition, archived, held, onRead, ref }: PlanDeskProps) {
  const { tradePlans: plans, marketSnapshot } = edition;
  const [perspective, setPerspective] = useState<Perspective | "auto">("auto");
  const [filter, setFilter] = useState<TradeAction | "all">("all");
  const [all, setAll] = useState(false);
  const [opened, setOpened] = useState(() => window.location.hash.slice(1));
  const automatic=perspective==="auto" && held.size>0;
  const current = plans.filter(plan => filter === "all" || plan.action === filter)
    .sort((a,b)=>automatic ? Number(held.has(quoteKey(b.ticker)))-Number(held.has(quoteKey(a.ticker))) : 0);
  const hasMore = current.length > 3;
  const expanded = all || current.slice(3).some(p => planId(p) === opened);
  const rows = expanded ? current : current.slice(0,3);
  const hasGuide = plans.some(p => !!p.guide);
  useImperativeHandle(ref, () => plan => {
    setFilter("all");
    setOpened(planId(plan));
  }, []);
  return <section className="panel plans" id="signals" aria-labelledby="signals-title">
    <header className="panel-title">
      <h2 id="signals-title"><Icon name="compass" size={24}/>{archived ? "当期建议" : "个股建议"}</h2>
      {hasGuide && <div className="desk-switch" role="group" aria-label="选择持仓情况">
        {held.size>0&&<button type="button" aria-pressed={automatic} onClick={()=>setPerspective("auto")}>按持仓</button>}
        <button type="button" aria-pressed={perspective === "entry"||(!held.size&&perspective==="auto")} onClick={() => setPerspective("entry")}>还没买</button>
        <button type="button" aria-pressed={perspective === "holding"} onClick={() => setPerspective("holding")}>已持有</button>
      </div>}
    </header>
    {archived && <p className="past-hint">{edition.date} 截稿时的看法，仅供回看。价格和条件未按今天更新。</p>}
    {!!plans.length && <p className="plan-tip">
      {automatic?"已标记的股票显示持有建议，其他显示入场观察。":"点开看条件、风险和来源。"}条件满足不代表已经交易。
    </p>}
    <div className="plan-rows" aria-live="polite">
      {rows.map(plan => {
        const { ticker, action, horizon, sources, guide } = plan;
        const id = planId(plan);
        const isOpen = opened === id;
        const quote = marketSnapshot?.stocks.find(q => quoteKey(q) === quoteKey(ticker));
        const angle = perspective==="auto" ? held.has(quoteKey(ticker)) ? "holding" : "entry" : perspective;
        const view = currentView(plan, angle);
        const entryCheck = angle === "entry" && guide?.entryCheck;
        const verified=plan.since && edition.desk?.checks.find(c=>c.since===plan.since&&c.action===plan.action&&
          quoteKey(c.ticker)===quoteKey(ticker)&&c.status==="met");
        const planRules = <>
          <div><dt>什么情况才行动</dt><dd><Words>{plan.trigger}</Words></dd></div>
          <div><dt>何时取消</dt><dd><Words>{plan.invalidation}</Words></dd></div>
        </>;
        return <article className="plan" id={id} key={id}>
          <h3>
            <button type="button" aria-controls={id+"-body"} aria-expanded={isOpen} className="plan-button" onClick={() => setOpened(isOpen ? "" : id)}>
              <span className="identity">
                <SymbolMark ticker={ticker}/>
                <span><b>{ticker.name}</b><small>{ticker.symbol} · {automatic?(angle==="holding"?"已持有":"还没买"):marketLabel[ticker.market]}</small></span>
              </span>
              <span className="decision">
                <span className="decision-line"><strong className={"stance " + action}>{view.label}</strong><small>{horizon}</small></span>
                <span className="verdict">{view.reason}</span>
              </span>
              {quote ? <span className="plan-price">
                <ClosingPrice quote={quote}/><time dateTime={quote.tradeDate}>{shortDate(quote.tradeDate)} 收盘</time>
              </span> : <span className="no-quote">暂无报价</span>}
              <Icon name="chevron" size={17}/>
            </button>
          </h3>
          <div id={id+"-body"} hidden={!isOpen} className="plan-evidence">
            <div className="plan-flags">
              <span>{entryCheck?"入场另看":verified?"原条件已满足，复核是否适用":planState(plan)} · {horizon}</span>
              <span>{entryCheck ? "还没买" : action === "short" ? "进阶情景 · 新手不建议做空" :
                (action === "add" || action === "reduce" ? "仅限已有仓位 · " : "") + (verified?"复核":"满足条件后才考虑") + tradeLabel[action]}</span>
            </div>
            <dl className="conditions">
              {guide && <div><dt>为什么</dt><dd><Words>{plan.rationale}</Words></dd></div>}
              {entryCheck ? <div><dt>什么时候再看</dt><dd><Words>{entryCheck}</Words></dd></div> : planRules}
              <div className="risk"><dt>主要风险</dt><dd><Words>{plan.risk}</Words></dd></div>
            </dl>
            {entryCheck && <details className="other-case" key={perspective}>
              <summary>{action === "short" ? "进阶情景：做空风险" : "仅适用于已持有：" + tradeLabel[action] + "条件"} <Icon name="chevron" size={15}/></summary>
              <dl className="conditions">{planRules}</dl>
            </details>}
            <div className="sources">
              {sources.map(s => <SourceLink key={s.url} source={s}/>)}
              {quote && <SourceLink source={quote.source}/>}
            </div>
            {guide && <a className="inline-action" href={"#news-" + guide.newsId}
              onClick={event => { event.preventDefault(); onRead(guide.newsId); }}>读对应新闻 <Icon name="next" size={15}/></a>}
          </div>
        </article>;
      })}
    </div>
    {!current.length && <p className="panel-empty">{plans.length ? "本期没有这类计划。" : "本期没有足够证据支持个股买卖，先看新闻。"}</p>}
    {!!plans.length && <footer className="plan-tools">
      {hasMore ? <button type="button" className="more-rows" aria-expanded={expanded} onClick={() => {
        if (expanded && current.slice(3).some(p => planId(p) === opened)) setOpened("");
        setAll(!expanded);
      }}>
        {expanded ? "收起更多建议" : "再看 " + (current.length - 3) + " 只股票"}<Icon name="chevron" size={16}/>
      </button> : <span>共 {current.length} 只</span>}
      <label className="plan-filter"><Icon name="filter" size={15}/><select value={filter} aria-label="按条件达成后的操作筛选"
        onChange={event => {setFilter(event.target.value as TradeAction | "all"); setAll(false); setOpened("");}}>
        <option value="all">全部计划</option>
        {tradeActions.map(a => <option value={a} key={a}>{tradeLabel[a]}条件</option>)}
      </select><Icon name="chevron" size={14}/></label>
    </footer>}
  </section>;
}

export function Observations({ edition }: { edition: Edition }) {
  const weekEnd=new Date(Date.parse(edition.date)+7*86400000).toISOString().slice(0,10);
  const firstLater=edition.calendar.findIndex(c=>c.date>weekEnd);
  return <>
    <section id="calendar" className="panel calendar" aria-labelledby="dates-title">
      <div className="panel-title">
        <h2 id="dates-title"><Icon name="calendar" size={21}/>关注日历</h2>
        <span>北京时间</span>
      </div>
      {edition.calendar.length ? <ol className="calendar-list">
        {edition.calendar.map((item, index) => <li key={index}>
          <time dateTime={item.date}>{item.date.slice(0,4) !== edition.date.slice(0,4) && <small>{item.date.slice(0,4)} 年</small>}{shortDate(item.date)}</time>
          <div>{firstLater===index&&<strong className="after-week">一周以后</strong>}<h3>{item.title}</h3><p>{item.focus}</p><SourceLink source={item.source}/></div>
        </li>)}
      </ol> : <p className="panel-empty">暂无已确认的后续事件。</p>}
    </section>
    {!!edition.recommendations.length && <section id="observations" className="panel observations" aria-label="投资观察">
      <div className="panel-title"><h2><Icon name="list" size={21}/>投资观察</h2></div>
      {edition.recommendations.map((item, i) => <details className="lens" key={i}>
        <summary><span><small>{item.horizon}</small>{item.target}</span><Icon name="chevron" size={16}/></summary>
        <p><Words>{item.action}</Words></p>
        <p><b>观察条件：</b><Words>{item.trigger}</Words></p>
        <p><b>风险：</b><Words>{item.risk}</Words></p>
      </details>)}
    </section>}
  </>;
}
