import React from "react";
import { sourceRole, type NewsSource, type Ticker } from "../lib/news-filter";
import type { StockQuote } from "../lib/edition";

type IconName = "signal" | "calendar" | "refresh" | "arrow" | "up" | "down" | "mixed" | "chevron" | "compass" | "list" | "sun" | "filter" | "next" | "article";
const paths: Record<IconName, React.ReactNode> = {
  sun: <path d="M3 17h18M6 20h12M6.75 14a5.25 5.25 0 0110.5 0M12 2v3M2 12h2M20 12h2M4 5l2 2M18 7l2-2"/>,
  filter: <path d="M3 7h5m4 0h9M3 17h9m4 0h5M8 4v6m8 4v6"/>,
  next: <path d="M4 12h16m-6-6 6 6-6 6"/>,
  article: <path d="M6 3h14v16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7h3m0 11V3m4 5h6m-6 4h6m-6 4h4"/>,
  signal: <><path d="M3 18h18"/><path d="M6 14v-3m6 3V7m6 7V3"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h3m3 0h2"/></>,
  refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 8a7 7 0 0 1 11-2l3 6M4 12l3 6a7 7 0 0 0 11-2"/></>,
  arrow: <path d="M7 17 17 7M7 7h10v10"/>,
  up: <path d="m3 16 6-6 4 4 7-7m-5 0h5v5"/>,
  down: <path d="m3 8 6 6 4-4 7 7m-5 0h5v-5"/>,
  mixed: <path d="M4 8h15m-4-4 4 4-4 4m5 4H5m4-4-4 4 4 4"/>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  compass: <><circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/></>,
  list: <path d="M5 6h2m3 0h9M5 12h2m3 0h9M5 18h2m3 0h9"/>,
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

export const shortDate = (date: string) => date.slice(5).replace("-", ".");
export const number = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
export const prices = { USD: "美元", CNY: "元", HKD: "港元" };

export function SourceLink({ source, showType = false }: { source: NewsSource; showType?: boolean }) {
  const role = showType ? sourceRole(source) : "other";
  return <a className="source" href={source.url} target="_blank" rel="noopener noreferrer">
    {role !== "other" && <span className={"source-type " + role}>{role === "primary" ? "一手" : "媒体"}</span>}
    {source.label}<Icon name="arrow" size={13}/>
  </a>;
}

export function Change({ pct }: { pct: number }) {
  const sign = pct > 0 ? "+" : pct < 0 ? "−" : "";
  const move = pct > 0 ? "gain" : pct < 0 ? "loss" : "flat";
  return <b className={"data-change " + move}>{sign}{Math.abs(pct).toFixed(2)}%</b>;
}

export function ClosingPrice({ quote }: { quote: StockQuote }) {
  return <span className="stock-move">
    <strong>{number.format(quote.close)} <small>{prices[quote.currency]}</small></strong>
    <Change pct={quote.changePct}/>
  </span>;
}

// Local marks keep the reader independent of any third-party image service.
export function SymbolMark({ ticker }: { ticker: Ticker }) {
  const { symbol, name, market } = ticker;
  const id = market + ":" + symbol;
  const letter = name.trim().slice(0, 1).toUpperCase();
  return <span aria-hidden="true" className="symbol-mark" data-symbol={id}>
    {id === "US:NVDA" ? <svg viewBox="0 0 32 32" width="29" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
        <rect x="6" y="6" width="20" height="20" rx="4"/><path d="M11 3v3m5-3v3m5-3v3m-10 20v3m5-3v3m5-3v3M3 11h3m-3 5h3m-3 5h3m20-10h3m-3 5h3m-3 5h3M11.5 21V11l9 10V11"/>
      </svg> : id === "US:ANT" ? <svg viewBox="0 0 36 30" width="28" fill="currentColor"><path fillRule="evenodd" d="M1 26 11 3h6l10 23h-6l-2-5H9l-2 5Zm10-10h6l-3-7.5ZM21 3h5l10 23h-5.5Z"/></svg>
      : id === "US:GOOGL" ? <svg viewBox="0 0 24 24" width="26" fill="none" strokeWidth="4.3">
        <path d="M4 8A9 9 0 0 1 18 5.3" stroke="#E84C3D"/><path d="M4.05 16.2A9 9 0 0 1 4 8" stroke="#FCBC05"/>
        <path d="M4 16A9 9 0 0 0 18 18.7" stroke="#34A853"/><path d="M16.8 19.6Q21.5 16.8 21 12H12" stroke="#4285F4"/>
      </svg>
      : id === "CN:301200" ? <svg viewBox="0 0 32 32" width="28" fill="currentColor"><path d="M4 4h6v9h10v6H4zm18 0h6v24h-6zM4 21h6v7H4Z"/><path d="M12 4h8v6h-8zm0 18h8v6h-8Z" opacity=".45"/></svg>
      : letter}
  </span>;
}
