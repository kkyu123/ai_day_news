import React, { useEffect, useMemo, useRef, useState } from "react";
import { directionLabel, directions, marketLabel, markets, quoteKey, sectors, type Edition } from "../lib/edition";
import {
  defaultNewsFilters, findStories, hasNewsFilters, readNewsQuery, recentIssueDates, readWatchlist,
  watchlistLimit, watchStorageKey, writeNewsQuery,
  type NewsFilters, type NewsRange, type NewsView, type StoryMatch, type Ticker,
} from "../lib/news-filter";

export function SearchGlyph({ size = 19 }: { size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="5.8"/><path d="m15 15 4.4 4.4"/></svg>;
}

export function focusNewsSearch() {
  const field = document.getElementById("news-query");
  if (field instanceof HTMLInputElement) {
    field.scrollIntoView({ block: "center" });
    field.focus({ preventScroll: true });
  }
}

type StoryPresentation = {
  compact: boolean;
  watched: ReadonlySet<string>;
  toggleWatch: (ticker: Ticker) => void;
  canAddWatch: boolean;
};
type DeskProps = {
  edition: Edition | null;
  dates: string[];
  loadArchive: (date: string) => Promise<Edition>;
  renderStory: (story: StoryMatch, presentation: StoryPresentation) => React.ReactNode;
};
type ArchiveStatus = { key: string; loading: boolean; failed: string[] };

export function NewsDesk({ edition, dates, loadArchive, renderStory }: DeskProps) {
  const [fromUrl] = useState(() => readNewsQuery(new URLSearchParams(window.location.search)));
  const [filters, setFilters] = useState<NewsFilters>(fromUrl.filters);
  const [range, setRange] = useState<NewsRange>(fromUrl.range);
  const [view, setView] = useState<NewsView>(fromUrl.view);
  const [watchlist, setWatchlist] = useState<Ticker[]>(() => {
    try { return readWatchlist(window.localStorage.getItem(watchStorageKey)); }
    catch { return []; }
  });
  const watched = useMemo(() => new Set(watchlist.map(quoteKey)), [watchlist]);
  const cache = useRef(new Map<string, Edition>());
  const [archives, setArchives] = useState<ReadonlyMap<string, Edition>>(() => new Map());
  const [archiveStatus, setArchiveStatus] = useState<ArchiveStatus>({ key: "", loading: false, failed: [] });
  const [retry, setRetry] = useState(0);

  const issueDates = edition ? recentIssueDates(dates, edition.date) : [];
  const archiveDates = issueDates.filter(date => date !== edition?.date);
  const archiveKey = archiveDates.join("|");

  useEffect(() => {
    if (range !== "recent" || !archiveKey) return;
    const missing = archiveKey.split("|").filter(date => !cache.current.has(date));
    if (!missing.length) {
      setArchiveStatus({ key: archiveKey, loading: false, failed: [] });
      return;
    }
    let canceled = false;
    setArchiveStatus({ key: archiveKey, loading: true, failed: [] });
    void Promise.allSettled(missing.map(async date => {
      const result = await loadArchive(date);
      if (result.date !== date) throw new Error("archive_date_mismatch");
      return result;
    })).then(results => {
      if (canceled) return;
      const failed: string[] = [];
      for (const [i, result] of results.entries()) {
        if (result.status === "fulfilled") cache.current.set(missing[i], result.value);
        else failed.push(missing[i]);
      }
      setArchives(new Map(cache.current));
      setArchiveStatus({ key: archiveKey, loading: false, failed });
    });
    return () => { canceled = true; };
  }, [range, archiveKey, loadArchive, retry]);

  useEffect(() => {
    const url = new URL(window.location.href);
    writeNewsQuery(url.searchParams, filters, range, view);
    if (url.href !== window.location.href) history.replaceState(history.state, "", url);
  }, [filters, range, view]);

  useEffect(() => {
    try { window.localStorage.setItem(watchStorageKey, JSON.stringify(watchlist)); }
    catch { /* Local persistence may be disabled in the browser. */ }
  }, [watchlist]);

  useEffect(() => {
    function action(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        focusNewsSearch();
      }
    }
    document.addEventListener("keydown", action);
    return () => document.removeEventListener("keydown", action);
  }, []);

  function setFacet<K extends keyof NewsFilters>(name: K, value: NewsFilters[K]) {
    setFilters(previous => ({ ...previous, [name]: value }));
  }
  function toggleWatch(ticker: Ticker) {
    const key = quoteKey(ticker);
    setWatchlist(previous => previous.some(item => quoteKey(item) === key)
      ? previous.filter(item => quoteKey(item) !== key)
      : previous.length < watchlistLimit ? [...previous, ticker] : previous);
  }

  const issues = edition ? [edition, ...(range === "recent" ? archiveDates.flatMap(date => {
    const item = archives.get(date);
    return item ? [item] : [];
  }) : [])] : [];
  const pending = range === "recent" && Boolean(archiveKey) &&
    issues.length < issueDates.length && (archiveStatus.key !== archiveKey || archiveStatus.loading);
  const failed = range === "recent" && archiveStatus.key === archiveKey ? archiveStatus.failed : [];
  const results = findStories(issues, filters, watched);
  const total = new Set(issues.flatMap(issue => issue.news.map(item => item.id))).size;
  const duplicateCount = results.reduce((count, item) => count + item.previousDates.length, 0);
  const active = hasNewsFilters(filters);
  const visibleMarkets = markets.filter(market => market !== "OTHER" || filters.market === market ||
    issues.some(issue => issue.news.some(news => news.tickers.some(ticker => ticker.market === market))));
  const clearFilters = () => setFilters({ ...defaultNewsFilters });
  const canAddWatch = watchlist.length < watchlistLimit;
  const presentation = { compact: view === "list", watched, toggleWatch, canAddWatch };

  return (
    <section className="news" id="news" aria-labelledby="news-title" data-focus={(active || range === "recent") && results.length <= 2 ? "true" : undefined}>
      <div className="section-head news-section-head">
        <div><div className="kicker">01 / NEWS DESK</div><h2 id="news-title">市场要闻</h2></div>
        <div className="desk-switch" role="group" aria-label="阅读视图">
          <button type="button" aria-pressed={view === "cards"} onClick={() => setView("cards")}>详情</button>
          <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>列表</button>
        </div>
      </div>

      <div className="news-desk" role="search" aria-label="检索与筛选晨报">
        <div className="news-search-line">
          <label className="news-search" htmlFor="news-query">
            <SearchGlyph/>
            <span className="sr-only">搜索新闻</span>
            <input id="news-query" type="search" value={filters.query} maxLength={96}
              placeholder="输入公司、股票代码或关键词" onChange={event => setFacet("query", event.target.value)}
              aria-describedby="news-search-hint" autoComplete="off"/>
          </label>
          <div className="desk-switch desk-range" role="group" aria-label="检索范围">
            <button type="button" aria-pressed={range === "issue"} onClick={() => setRange("issue")}>本期</button>
            <button type="button" aria-pressed={range === "recent"} onClick={() => setRange("recent")}>近 7 期</button>
          </div>
        </div>
        <p className="news-search-hint" id="news-search-hint">
          <span>例如 <button type="button" onClick={() => setFacet("query", "NVDA")}>NVDA</button> 或 <button type="button" onClick={() => setFacet("query", "昇腾")}>昇腾</button></span>
          <span className="shortcut-hint"><kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd></span>
        </p>

        <div className="desk-facets">
          <label>市场<select value={filters.market} onChange={event => setFacet("market", event.target.value as NewsFilters["market"])}>
            <option value="all">全部市场</option>
            {visibleMarkets.map(market => <option key={market} value={market}>{marketLabel[market]}</option>)}
          </select></label>
          <label>专题<select value={filters.sector} onChange={event => setFacet("sector", event.target.value as NewsFilters["sector"])}>
            <option value="all">全部专题</option>
            {sectors.map(sector => <option key={sector} value={sector}>{sector}</option>)}
          </select></label>
          <label>消息影响<select value={filters.direction} onChange={event => setFacet("direction", event.target.value as NewsFilters["direction"])}>
            <option value="all">全部方向</option>
            {directions.map(direction => <option key={direction} value={direction}>{directionLabel[direction]}</option>)}
          </select></label>
          <label title="一手指发布方原文或原始文件；多个链接不代表独立核验">出处<select value={filters.source} onChange={event => setFacet("source", event.target.value as NewsFilters["source"])}>
            <option value="all">全部出处</option>
            <option value="primary">含一手出处</option>
            <option value="media">含媒体报道</option>
            <option value="multiple">至少两个来源链接</option>
          </select></label>
        </div>

        <div className="desk-bottom">
          <button type="button" className="desk-watch" aria-pressed={filters.watchedOnly}
            onClick={() => setFacet("watchedOnly", !filters.watchedOnly)}>
            <span aria-hidden="true">{filters.watchedOnly ? "★" : "☆"}</span>只看自选<small>{watchlist.length}</small>
          </button>
          <button type="button" className="desk-reset" disabled={!active} onClick={clearFilters}>清空筛选</button>
        </div>
        {watchlist.length > 0 && <details className="watch-management">
          <summary>管理自选 · {watchlist.length}</summary>
          <div className="watch-pills">
            {watchlist.map(ticker => <button type="button" key={quoteKey(ticker)} onClick={() => toggleWatch(ticker)}
              aria-label={"移除自选 " + ticker.name + " " + ticker.symbol}>{ticker.symbol} {ticker.name} <span aria-hidden="true">×</span></button>)}
          </div>
          <p>仅保存在本机浏览器，切换日期时保留。</p>
        </details>}
      </div>

      {edition?.news.length && range === "issue" && !active && view === "cards" ? <section className="quick-brief" aria-label="本期优先读">
        <div className="quick-brief-head"><h3>本期优先读</h3><span>按晨报编排顺序</span></div>
        <ol>
          {edition.news.slice(0, 3).map((item, i) => <li key={item.id}>
            <a href={"#news-" + item.id}>
              <span className="quick-rank">0{i + 1}</span>
              <span><b>{item.title}</b><small>{item.sector} · {directionLabel[item.direction]}</small></span>
            </a>
          </li>)}
        </ol>
      </section> : null}

      <div className="desk-result-line" role="status" aria-live="polite">
        <span><strong>{results.length}</strong> 条匹配{total > 0 ? " / " + total + " 条要闻" : ""}</span>
        {range === "recent" && edition && <span>已检索 {issues.length} / {issueDates.length} 期{pending ? " · 正在读取往期" : ""}{duplicateCount ? " · 已归并 " + duplicateCount + " 条重复事件" : ""}</span>}
      </div>
      {failed.length > 0 && <p className="desk-archive-warning">{failed.length} 期存档暂时未加载，结果不完整。
        {" "}<button type="button" onClick={() => setRetry(value => value + 1)}>重试存档</button></p>}

      {edition?.note && range === "issue" && !active && <details className="edition-note desk-edition-note">
        <summary>本期编选说明</summary><p>{edition.note}</p>
      </details>}
      {results.length ? <div className={"article-stack" + (view === "list" ? " article-stack-list" : "")}>
        {results.map(row => <React.Fragment key={row.edition.date + ":" + row.item.id}>{renderStory(row, presentation)}</React.Fragment>)}
      </div> : <div className="empty desk-empty">
        <h3>{pending ? "正在检索往期" : filters.watchedOnly && !watchlist.length
          ? "还没有自选标的" : total > 0 ? "没有匹配的要闻" : edition ? "本期暂无可核实要闻" : "这里会显示本期要闻"}</h3>
        <p>{pending ? "往期加载后会自动补入结果。" : filters.watchedOnly && !watchlist.length
          ? "先清空筛选，再点新闻里的星标把股票加入自选。" : total > 0 ? "试试缩短关键词，或放宽一项筛选。"
          : "要闻会附上相关标的、影响逻辑和原文链接。"}</p>
        {active && <button type="button" onClick={clearFilters}>清空筛选</button>}
      </div>}
    </section>
  );
}
