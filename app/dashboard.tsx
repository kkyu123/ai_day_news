import React, { useCallback, useEffect, useRef, useState } from "react";
import { NewsDesk, SearchGlyph, focusNewsSearch } from "./news-desk";
import { EditionVideoPanel, type LoadEditionVideo } from "./edition-video";
import { orderedNews, type StoryMatch, type Ticker } from "../lib/news-filter";
import {
  beijingClock, beijingDate, directionLabel, marketLabel, quoteKey,
  type DashboardData, type Edition, type TradePlan,
} from "../lib/edition";
import { planId } from "../lib/reader";
import { gradeText } from "../lib/focus";
import { FocusDesk, usePositions } from "./focus";
import { Reviews } from "./review";
import { Dictionary, DictionaryButton, Words } from "./words";
import { MarketPanel, Observations, PlanDesk } from "./brief-panels";
import { ClosingPrice, Icon, shortDate, SourceLink } from "./shared";

const dateLabel = (date: string) => date.replaceAll("-", ".");
const chineseDate = new Intl.DateTimeFormat("zh-CN", {
  month: "long", day: "numeric", year: "numeric", weekday: "long", timeZone: "UTC",
});

// A link to a filtered-out item has to reveal the item before scrolling.
function goTo(id: string) {
  requestAnimationFrame(() => {
    const target = document.getElementById(id);
    if (!target) return;
    history.replaceState(history.state, "", "#" + id);
    target.scrollIntoView({block:"start"});
    target.querySelector<HTMLElement>(".plan-button, h3[tabindex]")?.focus({preventScroll:true});
  });
}

function Article({ row, currentDate, compact, watched, toggleWatch, canAddWatch, onPlan }: {
  row: StoryMatch; currentDate?: string; compact: boolean; watched: ReadonlySet<string>;
  toggleWatch: (ticker: Ticker) => void; canAddWatch: boolean; onPlan: (plan: TradePlan) => void;
}) {
  const { item, rank, edition, previousDates } = row;
  const otherDate = edition.date !== currentDate;
  const id = "news-" + (otherDate ? edition.date + "-" : "") + item.id;
  const plans = otherDate ? [] : edition.tradePlans.filter(plan => plan.guide?.newsId === item.id);
  const sources = [...new Map(item.sources.map(s => [s.url, s])).values()];
  const [expanded, setExpanded] = useState(false);
  const show = !compact || expanded;
  return <article className={"article panel" + (compact ? " article-compact" : "")} id={id} aria-labelledby={id + "-title"}>
    <header className="article-meta">
      <span className="article-rank">{String(rank).padStart(2, "0")}</span>
      {item.grade && <span className={"grade grade-"+item.grade}>{item.grade} · {gradeText[item.grade]}</span>}
      <span className={"impact " + item.direction}><Icon size={14} name={item.direction}/>{directionLabel[item.direction]}</span>
      <span>{item.sector}</span>
      {item.stage && <span className="stage">{item.stage}</span>}
      <time dateTime={item.sourceDate} title="消息来源日期">{shortDate(item.sourceDate)}</time>
    </header>
    <h3 id={id + "-title"} tabIndex={-1}>{item.title}</h3>
    {otherDate && <a className="story-issue" href={"?date=" + edition.date + "#news-" + item.id}>{shortDate(edition.date)} 期存档</a>}
    {show && <p className="fact"><Words>{item.fact}</Words></p>}
    <div className="tickers" aria-label="相关股票">
      {item.tickers.map(ticker => {
        const key = quoteKey(ticker);
        const quote = edition.marketSnapshot?.stocks.find(q => quoteKey(q) === key);
        const following = watched.has(key);
        const label = <span className="ticker-name">{ticker.name} <b>{ticker.symbol}</b></span>;
        return <div className="ticker-control" key={key}>
          {quote ? <a className="ticker" href={quote.source.url} target="_blank" rel="noopener noreferrer" title={quote.source.label}>
            {label}<ClosingPrice quote={quote}/><time dateTime={quote.tradeDate}>{shortDate(quote.tradeDate)} 收盘</time>
          </a> : <span className="ticker">{label}<small>{marketLabel[ticker.market]} · {ticker.market === "OTHER" ? "行情见原文" : "暂无收盘数据"}</small></span>}
          <button type="button" className="ticker-watch" aria-pressed={following} disabled={!following && !canAddWatch}
            aria-label={(following ? "移除自选 " : "加入自选 ") + ticker.symbol + " " + ticker.name}
            title={following ? "移除自选" : "加入自选"} onClick={() => toggleWatch(ticker)}>{following ? "★" : "☆"}</button>
        </div>;
      })}
    </div>
    {show && <>
      <dl className="story-explainer">
        <div><dt>怎么影响</dt><dd><Words>{item.why}</Words></dd></div>
        <div><dt>接下来看</dt><dd><Words>{item.watch}</Words></dd></div>
      </dl>
      <footer className="story-actions">
        <details className="citations">
          <summary>细节与来源 · {sources.length}<Icon name="chevron" size={15}/></summary>
          {item.detail && <p><Words>{item.detail}</Words></p>}
          <div className="sources">{sources.map(source => <SourceLink key={source.url} source={source} showType/>)}</div>
          {!!previousDates.length && <div className="event-history">
            <span>同一事件的往期版本</span>
            {previousDates.map(date => <a key={date} href={"?date=" + date + "#news-" + item.id}>{shortDate(date)} 期</a>)}
          </div>}
        </details>
        {plans.map(plan => <a key={planId(plan)} className="inline-action" href={"#" + planId(plan)}
          onClick={e => {e.preventDefault(); onPlan(plan);}}>查看 {plan.ticker.symbol} 建议 <Icon name="next" size={15}/></a>)}
      </footer>
    </>}
    {compact && <button type="button" className="inline-action" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? "收起解读" : "看解读与来源"}<Icon name="chevron" size={15}/></button>}
  </article>;
}

export default function Dashboard({
  initial, initialSelected, today, unavailable, loadEdition, loadArchive, loadVideo,
}: {
  initial: DashboardData;
  initialSelected: string;
  today: string;
  unavailable: boolean;
  loadEdition?: (date?: string) => Promise<DashboardData>;
  loadArchive?: (date: string) => Promise<Edition>;
  loadVideo?: LoadEditionVideo;
}) {
  const [data, setData] = useState(initial);
  const [selected, setSelected] = useState(initialSelected);
  const [localToday, setLocalToday] = useState(today);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(unavailable ? "晨报数据暂时读取失败，请稍后刷新。" : "");
  const requestVersion = useRef(0);
  const active = useRef(false);
  const requestData = useCallback(async (date: string) => {
    if (loadEdition) return loadEdition(date || undefined);
    const response = await fetch("/api/editions" + (date ? "?date=" + encodeURIComponent(date) : ""), {
      cache: "no-store", signal: AbortSignal.timeout(12000), headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error("read_failed");
    return await response.json() as DashboardData;
  }, [loadEdition]);
  const readArchive = useCallback(async (date: string) => {
    if (loadArchive) return loadArchive(date);
    const issue = (await requestData(date)).edition;
    if (!issue || issue.date !== date) throw new Error("archive_unavailable");
    return issue;
  }, [loadArchive, requestData]);
  const refresh = useCallback(async (date: string, mode: "user" | "quiet") => {
    if (mode === "quiet" && active.current) return;
    const version = ++requestVersion.current;
    active.current = true;
    if (mode === "user") {
      setLoading(true);
      setMessage("");
    }
    try {
      const next = await requestData(date);
      if (version !== requestVersion.current) return;
      setData(next);
      setLocalToday(beijingDate());
      setSelected(date);
      setMessage("");
      if (mode === "user") {
        const url = new URL(location.href);
        if (date !== selected) url.hash = "";
        if (date) url.searchParams.set("date", date);
        else url.searchParams.delete("date");
        history.replaceState(history.state, "", url);
      }
    } catch {
      if (version === requestVersion.current && mode === "user") setMessage("读取失败。保留上次显示的内容，请稍后再试。");
    } finally {
      if (version === requestVersion.current) {
        active.current = false;
        setLoading(false);
      }
    }
  }, [requestData, selected]);

  useEffect(() => {
    if (selected) return;
    const check = () => {
      if (document.visibilityState === "visible") void refresh("", "quiet");
    };
    const timer = window.setInterval(check, 5 * 60 * 1000);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [selected, refresh]);
  useEffect(() => {
    const anchor = window.location.hash.slice(1);
    if (!anchor) return;
    const frame = requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, []);

  const edition = data.edition;
  const positions=usePositions();
  const held=new Set(positions.items.map(quoteKey));

  const displayDate = edition?.date || selected || localToday;
  const archived = !!edition && (edition.date !== data.dates[0] || edition.date !== localToday);
  const readStory = useRef<() => void>(null);
  const openPlan = useRef<(plan: TradePlan) => void>(null);
  const revealNews = (id: string) => { readStory.current?.(); goTo("news-" + id); };

  const revealPlan = (plan: TradePlan) => { openPlan.current?.(plan); goTo(planId(plan)); };
  return <Dictionary>
    <a className="skip-link" href="#news">跳到要闻</a>
    <header className="site-header">
      <div className="header-inner">
        <a className="brand" href="./" aria-label="AI 股市晨报首页">
          <img width="36" height="36" src="./favicon.svg" alt=""/><strong>AI 股市晨报</strong>
        </a>
        <nav aria-label="栏目">
          {edition?.desk&&<a href="#focus">重点跟踪</a>}
          <a href="#signals"><span className="nav-extra">个股</span>建议</a><a href="#news">新闻<span className="nav-extra">解读</span></a>
          {edition?.desk&&<a href="#review"><span className="nav-extra">建议</span>复盘</a>}
          <a href="#market">大盘<span className="nav-extra">行情</span></a><a href="#calendar"><span className="nav-extra">关注</span>日历</a>
        </nav>
        <div className="tools">
          <button type="button" className="round-tool" onClick={focusNewsSearch} aria-label="搜索新闻" title="搜索新闻 (Ctrl + K)"><SearchGlyph/></button>
          <DictionaryButton/>
          <label className="tool archive">
            <Icon name="calendar" size={17}/>
            <select aria-label="选择晨报日期" value={selected} onChange={e => void refresh(e.target.value, "user")} disabled={loading}>
              <option value="">最新一期</option>
              {selected && !data.dates.includes(selected) && <option value={selected}>{dateLabel(selected)}</option>}
              {data.dates.map(date => <option key={date} value={date}>{dateLabel(date)}</option>)}
            </select>
            <Icon name="chevron" size={14}/>
          </label>
          <button type="button" className="round-tool refresh-button" onClick={() => void refresh(selected, "user")}
            disabled={loading} aria-label="刷新晨报" title="刷新晨报"><Icon name="refresh" size={19}/></button>
        </div>
      </div>
    </header>
    <main className={"shell"+(edition?.desk?" has-desk":"")}>
      {message && <p className="read-warning" role="status">{message}</p>}
      {edition && !selected && edition.date<localToday && <p className="read-warning" role="status">今天的晨报还未上线，以下是 {edition.date} 的存档。<button type="button" disabled={loading} onClick={()=>void refresh("","user")}>检查更新 ↻</button></p>}
      <section className="hero" aria-labelledby="brief-title">
        <div className="hero-copy">
          <div className="hero-date">
            <Icon name="sun" size={20}/>
            <time dateTime={displayDate}>{chineseDate.format(new Date(displayDate + "T00:00Z")).replace("星期", " 星期")}</time>
            <span>{edition ? beijingClock(edition.asOf) + " 截稿" : "每天 07:00"} · 北京时间</span>
            {archived && <b>历史回看</b>}
          </div>
          <h1 id="brief-title">{edition?.headline.includes("？")&&edition.headline.indexOf("？")<edition.headline.length-1?
            <>{edition.headline.slice(0,edition.headline.indexOf("？")+1)}<span className="headline-end">{edition.headline.slice(edition.headline.indexOf("？")+1)}</span></>:edition?.headline || (selected ? "这天还没有晨报" : "AI 股市晨报")}</h1>
          <p>{edition?.summary ? <Words>{edition.summary}</Words> : (unavailable && message ? "刷新后再试，或切换到其他日期。" : "挑出影响美股、A 股和港股的 AI 消息，说明哪些值得跟踪、哪些不必急着做决定。")}</p>
          {edition ? <div className="hero-actions">
            <a className="primary-action" href="#news">阅读 {edition.news.length} 条新闻 <Icon name="next" size={17}/></a>
            <a href="#signals">看个股建议 <Icon name="chevron" size={15}/></a>
          </div> : <button type="button" className="primary-action" onClick={() => void refresh("", "user")} disabled={loading}>查看最新一期</button>}
        </div>
      </section>
      {edition&&<FocusDesk issue={edition} positions={positions} archived={archived} onPlan={revealPlan} onRead={revealNews} key={edition.date}/>}
      <EditionVideoPanel edition={edition} loadVideo={loadVideo}/>
      {edition && <div className="content-grid">
        <div className="reading-column">
          {edition.desk&&<Reviews key={edition.asOf} issue={edition}/>}
          <PlanDesk held={held} ref={openPlan} key={edition.date+":"+positions.items.map(quoteKey).join()} edition={edition} archived={archived} onRead={revealNews}/>
          <NewsDesk ref={readStory} edition={edition} dates={data.dates} loadArchive={readArchive}
            renderStory={(row, options) => <Article row={row} currentDate={edition.date} {...options}
              onPlan={revealPlan}/>}/>
        </div>
        <aside className="aside" key={edition.date} aria-label="市场与日历">
          <MarketPanel snapshot={edition.marketSnapshot} flows={edition.desk?.flows}/>
          <Observations edition={edition}/>
          {edition.news.length > 0 && <section className="panel issue-links" aria-label="本期新闻目录">
            <div className="panel-title"><h2><Icon name="article" size={21}/>本期目录</h2><a href="#signals">回到建议 ↑</a></div>
            <ol>{orderedNews(edition).map((item,i) => <li key={item.id}>
              <a href={"#news-" + item.id} onClick={e => {e.preventDefault(); revealNews(item.id);}}>
                <span>{String(i+1).padStart(2,"0")}</span>{item.title}
              </a>
            </li>)}</ol>
          </section>}
        </aside>
      </div>}
      <footer className="footer">
        <a href="#brief-title">回到晨报顶部 ↑</a>
        <p>目标更新时间为北京时间 07:00，实际截稿时间见页首。 建议基于截稿时的资料，未结合个人仓位、投资期限或风险承受能力。</p>
      </footer>
    </main>
  </Dictionary>;
}
