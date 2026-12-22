import {
  directions, grades, markets, quoteKey, sectors, type Grade,
  type Direction, type Edition, type Market, type NewsItem,
} from "./edition.ts";

export type Ticker = NewsItem["tickers"][number];
export type NewsSource = NewsItem["sources"][number];
export type NewsRange = "issue" | "recent";
export type NewsView = "cards" | "list";
export type SourceRole = "primary" | "media" | "other";
export type NewsFilters = {
  grade: Grade | "all";
  query: string;
  market: Market | "all";
  sector: NewsItem["sector"] | "all";
  direction: Direction | "all";
  source: "all" | "primary" | "media" | "multiple";
  watchedOnly: boolean;
};
export type StoryMatch = {
  item: NewsItem;
  edition: Edition;
  rank: number;
  previousDates: string[];
};
export const defaultNewsFilters: NewsFilters = {
  grade:"all", query: "", market: "all", sector: "all", direction: "all", source: "all", watchedOnly: false,
};
export const watchStorageKey = "ai-stock-brief.watchlist.v1";
export const watchlistLimit = 48;
const sourceFilters = ["primary", "media", "multiple"] as const;
const normalize = (text: string) => text.normalize("NFKC").toLowerCase();
const comparable = (text: string) => normalize(text).replace(/[\s\p{P}\p{S}]+/gu, "");

const establishedPublishers = new Set([
  "aboutamazon.com", "aws.amazon.com", "blogs.nvidia.com", "nvidianews.nvidia.com", "investor.marvell.com",
  "cerebras.ai", "digitalchina.com", "stepfun.com", "help.aliyun.com", "bis.gov", "bea.gov",
  "nda.gov.cn", "nyse.com", "americas.kioxia.com", "kioxia-holdings.com",
]);
const knownMedia = new Set([
  "apnews.com", "ithome.com", "reuters.com", "finance.yahoo.com", "investing.com", "news.mysteel.com",
  "wsj.com", "ft.com", "nytimes.com", "bloomberg.com", "cnbc.com", "caixin.com",
]);

// Legacy items never count a shared platform or an unknown domain as a first-party source.
export function sourceRole(source: NewsSource): SourceRole {
  if (source.kind) return source.kind;
  const url = new URL(source.url);
  const host = url.hostname.replace(/^www\./, "");
  if (establishedPublishers.has(host) ||
      (host === "static.cninfo.com.cn" && url.pathname.startsWith("/finalpage/")) ||
      ((host === "www1.hkexnews.hk" || host === "hkexnews.hk") && url.pathname.startsWith("/listedco/")) ||
      (host === "sec.gov" && /^\/archives\/edgar\//i.test(url.pathname)) ||
      (host === "github.com" && /^\/deepseek-ai\/[^/]+\/(?:commit|blob|releases)(?:\/|$)/i.test(url.pathname)) ||
      (host === "s21.q4cdn.com" && url.pathname.startsWith("/371534297/files/"))) return "primary";
  return knownMedia.has(host) ? "media" : "other";
}

export function recentIssueDates(dates: readonly string[], anchor: string): string[] {
  if (!anchor) return [];
  return [...new Set([anchor, ...dates])].filter(date => date <= anchor).sort().reverse().slice(0, 7);
}

export function hasNewsFilters(filters: NewsFilters): boolean {
  return Boolean(filters.grade !== "all" || filters.query.trim() || filters.market !== "all" || filters.sector !== "all" ||
    filters.direction !== "all" || filters.source !== "all" || filters.watchedOnly);
}

export function readNewsQuery(params: URLSearchParams): { filters: NewsFilters; range: NewsRange; view: NewsView } {
  const facet = <T extends string>(key: string, supported: readonly T[]): T | "all" => {
    const value = params.get(key);
    return supported.find(entry => entry === value) ?? "all";
  };
  return {
    filters: {
      query: (params.get("q") ?? "").trim().slice(0, 96),
      grade: facet("grade", grades), market: facet("market", markets), sector: facet("sector", sectors),
      direction: facet("impact", directions), source: facet("source", sourceFilters), watchedOnly: false,
    },
    range: params.get("range") === "recent" ? "recent" : "issue",
    view: params.get("view") === "list" ? "list" : "cards",
  };
}

export function writeNewsQuery(params: URLSearchParams, filters: NewsFilters, range: NewsRange, view: NewsView): void {
  const fields = {
    grade: filters.grade, q: filters.query.trim().slice(0, 96), market: filters.market, sector: filters.sector,
    impact: filters.direction, source: filters.source, range, view,
  };
  const defaults = { grade:"all", q: "", market: "all", sector: "all", impact: "all", source: "all", range: "issue", view: "cards" };
  for (const [key, value] of Object.entries(fields)) {
    if (value === defaults[key as keyof typeof defaults]) params.delete(key);
    else params.set(key, value);
  }
}

function supportsToken(raw: string, tickers: readonly Ticker[], text: readonly string[]): boolean {
  const qualified = raw.match(/^(\d{4,6})\.(hk|sz|sh|bj)$/u);
  if (qualified) {
    const [, symbol, suffix] = qualified;
    return tickers.some(t => suffix === "hk"
      ? t.market === "HK" && quoteKey(t) === quoteKey({ market: "HK", symbol })
      : t.market === "CN" && t.symbol === symbol);
  }
  const term = comparable(raw);
  if (!term) return true;
  if (text.some(field => field.includes(term))) return true;
  return tickers.some(t => comparable(t.symbol).includes(term) || comparable(t.name).includes(term));
}

export function orderedNews(issue:Edition) {
  return issue.desk ? [...issue.news].sort((a,b)=>(a.grade?grades.indexOf(a.grade):4)-(b.grade?grades.indexOf(b.grade):4)) : issue.news;
}

export function findStories(
  editions: readonly Edition[], filters: NewsFilters, watched: ReadonlySet<string> = new Set(),
): StoryMatch[] {
  const tokens = normalize(filters.query).trim().split(/\s+/u).filter(token => comparable(token)).slice(0, 12);
  const events = new Map<string, StoryMatch>();
  for (const edition of [...editions].sort((a, b) => b.date.localeCompare(a.date))) {
    for (const [i, item] of orderedNews(edition).entries()) {
      if (filters.grade !== "all" && filters.grade !== item.grade) continue;
      if (filters.direction !== "all" && filters.direction !== item.direction) continue;
      if (filters.sector !== "all" && filters.sector !== item.sector) continue;
      if (filters.source === "multiple" && new Set(item.sources.map(s => s.url)).size < 2) continue;
      if ((filters.source === "primary" || filters.source === "media") &&
          !item.sources.some(s => sourceRole(s) === filters.source)) continue;
      const tickers = item.tickers.filter(t =>
        (filters.market === "all" || t.market === filters.market) &&
        (!filters.watchedOnly || watched.has(quoteKey(t))));
      if (!tickers.length) continue;
      if (tokens.length) {
        const text = [item.title, item.fact, item.stage ?? "", item.detail ?? "", item.why, item.watch, item.sector, ...item.sources.map(s => s.label)].map(comparable);
        if (!tokens.every(token => supportsToken(token, tickers, text))) continue;
      }
      const existing = events.get(item.id);
      if (!existing) events.set(item.id, { item, edition, rank: i + 1, previousDates: [] });
      else if (edition.date !== existing.edition.date && !existing.previousDates.includes(edition.date)) {
        existing.previousDates.push(edition.date);
      }
    }
  }
  return [...events.values()];
}

export function readWatchlist(raw: string | null): Ticker[] {
  try {
    const items: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(items)) return [];
    const list = new Map<string, Ticker>();
    for (const item of items.slice(0, watchlistLimit * 2)) {
      if (!item || typeof item !== "object" || !markets.includes(item.market) ||
          typeof item.symbol !== "string" || !/^[A-Z0-9._-]{1,24}$/.test(item.symbol) ||
          typeof item.name !== "string" || !item.name.trim() || item.name.length > 40) continue;
      const ticker: Ticker = { market: item.market, symbol: item.symbol, name: item.name.trim() };
      list.set(quoteKey(ticker), ticker);
      if (list.size >= watchlistLimit) break;
    }
    return [...list.values()];
  } catch { return []; }
}
