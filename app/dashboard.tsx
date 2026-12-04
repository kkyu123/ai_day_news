"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { NewsDesk, SearchGlyph, focusNewsSearch } from "./news-desk";
import { EditionVideoPanel, type LoadEditionVideo } from "./edition-video";
import { sourceRole, type NewsSource, type StoryMatch, type Ticker } from "../lib/news-filter";
import {
  beijingClock, beijingDate, directionLabel, directions, marketLabel, quoteKey, tradeActions, tradeLabel,
  type DashboardData, type Edition, type MarketSnapshot, type NewsItem, type StockQuote, type TradeAction, type TradePlan,
} from "../lib/edition";

type IconName = "signal" | "calendar" | "refresh" | "arrow" | "up" | "down" | "mixed" | "chevron" | "compass" | "clock" | "list";
const paths: Record<IconName, React.ReactNode> = {
  signal: <><path d="M3 18h18"/><path d="M6 14v-3m6 3V7m6 7V3"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h3m3 0h2"/></>,
  refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 8a7 7 0 0 1 11-2l3 6M4 12l3 6a7 7 0 0 0 11-2"/></>,
  arrow: <path d="M7 17 17 7M7 7h10v10"/>,
  up: <path d="m3 16 6-6 4 4 7-7m-5 0h5v5"/>,
  down: <path d="m3 8 6 6 4-4 7 7m-5 0h5v-5"/>,
  mixed: <path d="M4 8h15m-4-4 4 4-4 4m5 4H5m4-4-4 4 4 4"/>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  compass: <><circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  list: <path d="M5 6h2m3 0h9M5 12h2m3 0h9M5 18h2m3 0h9"/>,
};

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

const num = (n: number) => String(n).padStart(2, "0");
const dateLabel = (date: string) => date.replaceAll("-", ".");
const shortDate = (date: string) => date.slice(5).replace("-", ".");
const unique = <T,>(items: T[]) => Array.from(new Set(items));

function Balance({ items }: { items: NewsItem[] }) {
  const counts = { up: 0, down: 0, mixed: 0 };
  for (const item of items) counts[item.direction]++;
  const total = items.length;
  const circumference = 2 * Math.PI * 45;
  let offset = 0;
  return (
    <div className="balance" aria-label="本期消息影响分布">
      <div className="balance-title"><span className="mini-rule" /> 消息影响分布</div>
      <div className="balance-body">
        <div className="donut" aria-hidden="true">
          <svg viewBox="0 0 112 112" width="112" height="112" fill="none">
            <circle className="donut-track" cx="56" cy="56" r="45" strokeWidth="8"/>
            {directions.map((direction) => {
              const length = total ? (counts[direction] / total) * circumference : 0;
              const start = offset;
              offset += length;
              if (!length) return null;
              return <circle key={direction} className={"donut-arc arc-" + direction} cx="56" cy="56" r="45" strokeWidth="8"
                strokeDasharray={Math.max(0, length - (counts[direction] === total ? 0 : 4)) + " " + circumference}
                strokeDashoffset={-start} transform="rotate(-90 56 56)"/>;
            })}
          </svg>
          <div className="donut-center"><strong>{num(total)}</strong><span>条要闻</span></div>
        </div>
        <ul className="legend">
          {directions.map((direction) => <li key={direction}>
            <span className={"legend-dot " + direction}/><span>{directionLabel[direction]}</span>
            <strong>{num(counts[direction])}</strong>
          </li>)}
        </ul>
      </div>
      <p className="balance-note">统计的是新闻影响方向，不是涨跌幅</p>
    </div>
  );
}

function SourceLink({ source, showType = false }: { source: NewsSource; showType?: boolean }) {
  const role = showType ? sourceRole(source) : "other";
  return <a className="source" href={source.url} target="_blank" rel="noopener noreferrer">
    {role !== "other" && <span className={"source-type " + role}>{role === "primary" ? "一手" : "媒体"}</span>}
    {source.label}
  </a>;
}

const closeFormat = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const indexFormat = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quoteMarkets = ["US", "CN", "HK"] as const;
type Quotes = Map<string, StockQuote>;

function Change({ pct }: { pct: number }) {
  const sign = pct > 0 ? "+" : pct < 0 ? "−" : "";
  const move = pct > 0 ? "gain" : pct < 0 ? "loss" : "flat";
  return <b className={"data-change " + move}>{sign}{Math.abs(pct).toFixed(2)}%</b>;
}

function MarketPanel({ snapshot }: { snapshot?: MarketSnapshot }) {
  return (
    <section className="market-panel" id="market" aria-labelledby="market-title">
      <div className="market-head">
        <div><div className="kicker">MARKET SNAPSHOT</div><h2 id="market-title">大盘行情</h2></div>
        {snapshot && <span className="market-stamp"><time dateTime={snapshot.asOf}>{beijingDate(snapshot.asOf).slice(5)} {beijingClock(snapshot.asOf)}</time> · 北京时间截稿</span>}
      </div>
      {snapshot ? <>
        <p className="market-caption">各市场截稿时最近的常规收盘。涨跌幅相对上一交易日收盘，不含盘前盘后。</p>
        <div className="market-groups">
          {quoteMarkets.map((market) => {
            const indices = snapshot.indices.filter((quote) => quote.market === market);
            return <div className="market-group" key={market}>
              <h3>{marketLabel[market]}</h3>
              {indices.length ? <ul>{indices.map((quote) => <li key={quote.symbol}>
                <a className="index-quote" href={quote.source.url} target="_blank" rel="noopener noreferrer" title={quote.source.label}>
                  <span className="index-name">{quote.name}<time dateTime={quote.tradeDate}>{shortDate(quote.tradeDate)} 收盘</time></span>
                  <strong>{indexFormat.format(quote.close)}</strong>
                  <Change pct={quote.changePct}/>
                </a>
              </li>)}</ul> : <p className="market-no-data">本期暂无可核实数据</p>}
            </div>;
          })}
        </div>
      </> : <p className="market-caption">本期存档未收录行情快照。</p>}
    </section>
  );
}

function StockMove({ quote }: { quote: StockQuote }) {
  return <span className="stock-move">
    <strong>{closeFormat.format(quote.close)} <abbr>{quote.currency}</abbr></strong>
    <Change pct={quote.changePct}/>
    <time dateTime={quote.tradeDate}>{shortDate(quote.tradeDate)} 收盘</time>
  </span>;
}

const tradeIcons: Record<TradeAction, IconName> = {
  add: "up", reduce: "down", long: "arrow", short: "down",
};

function TradeDesk({ plans, quotes }: { plans: TradePlan[]; quotes?: Quotes }) {
  const [action, setAction] = useState<TradeAction | "all">("all");
  const visible = plans.filter((plan) => action === "all" || plan.action === action);
  return (
    <section className="trade-desk" id="signals" aria-labelledby="signals-title">
      <div className="section-head trade-head">
        <div><div className="kicker">TRADE DESK</div><h2 id="signals-title">交易计划</h2></div>
        {plans.length > 0 && <div className="filter-group trade-filters" role="group" aria-label="操作筛选">
          <button type="button" aria-pressed={action === "all"} onClick={() => setAction("all")}>全部</button>
          {tradeActions.map((value) => <button key={value} type="button" className={value}
            aria-pressed={action === value} onClick={() => setAction(value)}>{tradeLabel[value]}</button>)}
        </div>}
      </div>
      <p className="desk-caption">按财报、公告和市场信号制定。条件未满足时先观望；加仓和减持仅适用于已有持仓。</p>
      <span className="sr-only" role="status">显示 {visible.length} 项交易计划</span>
      {visible.length > 0 ? <div className="trade-grid">
        {visible.map(({ ticker, action, state, horizon, rationale, trigger, invalidation, risk, sources }) => {
          const quote = quotes?.get(quoteKey(ticker));
          return (
          <article className={"trade-card " + action} key={ticker.market + ticker.symbol}>
            <div className="trade-top"><span className="trade-badge"><Icon name={tradeIcons[action]} size={17}/>{tradeLabel[action]}</span>
              <span className="trade-state"><span aria-hidden="true"/>{state === "review" ? "交易日前复核" : "待触发"}</span></div>
            <h3><b>{ticker.symbol}</b><span>{ticker.name}</span></h3>
            <p className="trade-horizon">{marketLabel[ticker.market]} <span aria-hidden="true">/</span> {horizon}</p>
            {quote && <a className="trade-quote" href={quote.source.url} target="_blank" rel="noopener noreferrer" title={quote.source.label}><StockMove quote={quote}/></a>}
            <p className="trade-rationale">{rationale}</p>
            <dl className="trade-conditions">
              <div><dt>触发</dt><dd>{trigger}</dd></div>
              <div><dt>失效</dt><dd>{invalidation}</dd></div>
            </dl>
            <details className="watch trade-risk">
              <summary>风险与原文<Icon name="chevron" size={14}/></summary>
              <p>{risk}</p>
              <div className="sources">{sources.map((source) => <SourceLink key={source.url} source={source}/>)}</div>
            </details>
          </article>
          );
        })}
      </div> : <div className="trade-empty">{plans.length ? "本期没有这类操作。" : "本期暂无可核实且具备明确触发条件的具体操作。"}</div>}
    </section>
  );
}

function Article({ row, currentDate, compact, watched, toggleWatch, canAddWatch }: {
  row: StoryMatch; currentDate?: string; compact: boolean; watched: ReadonlySet<string>;
  toggleWatch: (ticker: Ticker) => void; canAddWatch: boolean;
}) {
  const { item, rank, edition, previousDates } = row;
  const relatedIssue = edition.date !== currentDate;
  const articleId = "news-" + (relatedIssue ? edition.date + "-" : "") + item.id;
  const quotes = edition.marketSnapshot ? new Map(edition.marketSnapshot.stocks.map(quote => [quoteKey(quote), quote])) : undefined;
  const itemMarkets = unique(item.tickers.map(({ market }) => market));
  const sources = [...new Map(item.sources.map(source => [source.url, source])).values()];
  const isPrimary = sources.some(source => sourceRole(source) === "primary");
  const evidence = <>
    <p className="reason"><b>影响逻辑</b><span>{item.why}</span></p>
    <details className="watch">
      <summary>验证信号<Icon name="chevron" size={14}/></summary>
      <p>{item.watch}</p>
    </details>
    <div className="sources" aria-label="来源">
      {sources.map((source) => <SourceLink key={source.url} source={source} showType/>)}
    </div>
    {previousDates.length > 0 && <div className="event-history">
      <span>同一事件的往期版本</span>
      {previousDates.map(date => <a key={date} href={"?date=" + date + "#news-" + item.id}>{shortDate(date)} 期</a>)}
    </div>}
  </>;
  return (
    <article className={"article" + (compact ? " article-compact" : "")} aria-labelledby={articleId}>
      <div className="article-rank" aria-label={"当期排序 " + rank}>{num(rank)}</div>
      <div className="article-content">
        <div className="article-meta">
          <span className={"impact " + item.direction}><Icon size={14} name={item.direction}/>{directionLabel[item.direction]}</span>
          <span>{item.sector}</span>
          <span className="meta-dot" aria-hidden="true"/>
          <span>{itemMarkets.map((market) => marketLabel[market]).join(" / ")}</span>
          {isPrimary && <span className="first-party" title="含发布方原文、公告或原始文件">一手出处</span>}
          <time dateTime={item.sourceDate} title="来源所列日期">{shortDate(item.sourceDate)}</time>
        </div>
        <h3 id={articleId}>{item.title}</h3>
        {relatedIssue && <a className="story-issue" href={"?date=" + edition.date + "#news-" + item.id}>{shortDate(edition.date)} 期存档</a>}
        {!compact && <p className="fact">{item.fact}</p>}
        <div className="tickers" aria-label="相关标的">
          {item.tickers.map((ticker) => {
            const key = quoteKey(ticker);
            const quote = quotes?.get(key);
            const following = watched.has(key);
            const name = <span className="ticker-name"><b>{ticker.symbol}</b> {ticker.name}</span>;
            return <div className="ticker-control" key={key}>
              {quote ? <a className="ticker ticker-with-quote" href={quote.source.url} target="_blank" rel="noopener noreferrer" title={quote.source.label}>
                {name}<StockMove quote={quote}/>
              </a> : <span className="ticker">{name}{quotes && <span className="quote-missing">暂无收盘数据</span>}</span>}
              <button type="button" className="ticker-watch" aria-pressed={following} disabled={!following && !canAddWatch}
                aria-label={(following ? "移除自选 " : "加入自选 ") + ticker.symbol + " " + ticker.name}
                title={following ? "移除自选" : "加入自选"} onClick={() => toggleWatch(ticker)}>{following ? "★" : "☆"}</button>
            </div>;
          })}
        </div>
        {compact ? <details className="watch compact-evidence">
          <summary>展开事实与来源（{sources.length} 个链接）<Icon name="chevron" size={14}/></summary>
          <p className="fact">{item.fact}</p>{evidence}
        </details> : evidence}
      </div>
    </article>
  );
}

function Observations({ edition }: { edition: Edition | null }) {
  return (
    <aside className="aside" aria-label="投资观察与日历">
      <section id="observations" className="rail-panel observations">
        <div className="rail-head">
          <span className="rail-icon"><Icon name="compass" size={22}/></span>
          <div><div className="kicker">03 / INVESTMENT LENS</div><h2>投资观察</h2></div>
        </div>
        {edition?.recommendations.length ? (
          <ol className="recommendations">
            {edition.recommendations.map((item, index) => <li key={index}>
              <span className="horizon">{item.horizon}</span>
              <h3>{item.target}</h3>
              <p className="action">{item.action}</p>
              <dl className="conditions">
                <div><dt>触发</dt><dd>{item.trigger}</dd></div>
                <div><dt>风险</dt><dd>{item.risk}</dd></div>
              </dl>
            </li>)}
          </ol>
        ) : <p className="rail-empty">本期暂无投资观察。</p>}
      </section>
      <section className="rail-panel catalyst" aria-labelledby="catalyst-title">
        <div className="rail-head">
          <span className="rail-icon"><Icon name="calendar" size={21}/></span>
          <div><div className="kicker">04 / CATALYST WATCH</div><h2 id="catalyst-title">关注日历</h2></div>
        </div>
        {edition?.calendar.length ? (
          <ol className="calendar-list">
            {edition.calendar.map((item, index) => <li key={index}>
              <time dateTime={item.date}>{shortDate(item.date)}</time>
              <div><h3>{item.title}</h3><p>{item.focus}</p><SourceLink source={item.source}/></div>
            </li>)}
          </ol>
        ) : <p className="rail-empty">暂无已确认的后续事件。</p>}
      </section>
    </aside>
  );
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
  }, [requestData]);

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
  const quotes = edition?.marketSnapshot ? new Map(edition.marketSnapshot.stocks.map((quote) => [quoteKey(quote), quote])) : undefined;
  const articles = edition?.news ?? [];
  const tickerCount = unique(articles.flatMap((item) => item.tickers.map((ticker) => ticker.market + ":" + ticker.symbol))).length;
  const displayDate = edition?.date || selected || localToday;
  const editionStatus = !edition ? "尚未出刊" : edition.date !== data.dates[0] ? "历史回看" : edition.date < localToday ? "最近一期" : "最新一期";

  return (
    <>
      <a className="skip-link" href="#news">跳到要闻</a>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="./" aria-label="AI 股市晨报首页">
            <span className="brand-mark"><Icon name="signal" size={24}/></span>
            <span className="brand-type"><strong>AI 股市晨报</strong><span>SIGNAL DESK</span></span>
          </a>
          <nav aria-label="栏目"><a href="#market">大盘行情</a><a href="#news">市场要闻</a><a href="#signals">交易计划</a><a href="#observations">投资观察</a></nav>
          <button type="button" className="header-search" onClick={focusNewsSearch}><SearchGlyph size={17}/>搜新闻</button>
          <div className="schedule-chip"><span className="status-dot"/>每日 07:00 <span className="tz">· 北京时间</span></div>
        </div>
      </header>
      <main className="shell">
        <div className="issue-bar">
          <div className="issue-meta"><span className="kicker">DAILY EDITION</span><span className="meta-dot" aria-hidden="true"/>
            <time dateTime={displayDate}>{dateLabel(displayDate)}</time><span className="edition-state">{editionStatus}</span></div>
          <div className="tools">
            <label className="archive">
              <Icon name="calendar" size={16}/><span className="sr-only">选择晨报日期</span>
              <select aria-label="选择晨报日期" value={selected} onChange={(event) => {
                void refresh(event.target.value, "user");
              }} disabled={loading}>
                <option value="">最新一期</option>
                {selected && !data.dates.includes(selected) && <option value={selected}>{dateLabel(selected)}</option>}
                {data.dates.map((date) => <option key={date} value={date}>{dateLabel(date)}</option>)}
              </select>
              <Icon name="chevron" size={13}/>
            </label>
            <button type="button" className="refresh-button" onClick={() => void refresh(selected, "user")} disabled={loading} aria-label="刷新晨报">
              <Icon name="refresh" size={16}/><span>{loading ? "读取中" : "刷新"}</span>
            </button>
          </div>
        </div>
        {message && <p className="read-warning" role="status">{message}</p>}
        <MarketPanel snapshot={edition?.marketSnapshot}/>
        <section className="hero" aria-labelledby="brief-title">
          <div className="hero-copy">
            <div className="hero-kicker"><span className="mini-rule"/> 今日主线 <span className="kicker">/ MARKET BRIEFING</span></div>
            <h1 id="brief-title">{edition?.headline || (selected ? "所选日期暂无晨报" : "AI 股市晨报")}</h1>
            <p>{edition?.summary || (unavailable && message ? "数据暂时不可用，刷新或稍后再试。" : "每期追踪美股、A 股和港股的 AI 相关大事，拆解消息如何影响股价，以及哪些信号值得继续验证。")}</p>
            <div className="hero-foot">
              <span><Icon name="clock" size={15}/>{edition ? "截稿 " + beijingClock(edition.asOf) + " · 北京时间" : "北京时间 07:00 更新"}</span>
              <span><Icon name="list" size={16}/>{edition ? tickerCount + " 个相关标的" : "覆盖 美股 / A 股 / 港股"}</span>
            </div>
          </div>
          <Balance items={articles}/>
        </section>
        <EditionVideoPanel edition={edition} loadVideo={loadVideo}/>
        <div className="content-grid">
          <NewsDesk edition={edition} dates={data.dates} loadArchive={readArchive}
            renderStory={(row, presentation) => <Article row={row} currentDate={edition?.date} {...presentation}/>}/>
          <Observations edition={edition}/>
        </div>
        <TradeDesk key={edition?.date ?? "empty"} plans={edition?.tradePlans ?? []} quotes={quotes}/>
        <footer className="footer">
          <span><Icon name="signal" size={16}/> SIGNAL DESK · AI 股市晨报</span>
          <p>影响方向为基于公开信息的判断。新闻时间以原文为准，截稿及更新采用北京时间。</p>
          {data.publishedAt && <span>发布于 {dateLabel(beijingDate(data.publishedAt))} {beijingClock(data.publishedAt)}</span>}
        </footer>
      </main>
    </>
  );
}

