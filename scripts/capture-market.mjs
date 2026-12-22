import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { editionSchema, quoteKey } from "../lib/edition.ts";

const zone = { US:"America/New_York", CN:"Asia/Shanghai", HK:"Asia/Hong_Kong" };
const closing = { US:"16:00", CN:"15:00", HK:"16:10" };
const currency = { US:"USD", CN:"CNY", HK:"HKD" };
const indexList = [
  { market:"US", symbol:"SPX", name:"标普 500", feed:"^GSPC" },
  { market:"US", symbol:"IXIC", name:"纳斯达克综合", feed:"^IXIC" },
  { market:"US", symbol:"DJI", name:"道琼斯工业", feed:"^DJI" },
  { market:"US", symbol:"SOX", name:"费城半导体", feed:"^SOX" },
  { market:"CN", symbol:"000001", name:"上证指数", feed:"1.000001" },
  { market:"CN", symbol:"399001", name:"深证成指", feed:"0.399001" },
  { market:"CN", symbol:"399006", name:"创业板指", feed:"0.399006" },
  { market:"HK", symbol:"HSI", name:"恒生指数", feed:"100.HSI" },
  { market:"HK", symbol:"HSTECH", name:"恒生科技", feed:"124.HSTECH" },
];

function localStamp(instant, market) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: zone[market], year:"numeric", month:"2-digit", day:"2-digit",
    hour:"2-digit", minute:"2-digit", hourCycle:"h23",
  }).formatToParts(instant).map(({type,value}) => [type,value]));
  return { date:p.year + "-" + p.month + "-" + p.day, clock:p.hour + ":" + p.minute };
}
const shiftDate = (date, days) => new Date(Date.parse(date) + days*86400000).toISOString().slice(0,10);
const round = (n, digits = 2) => Number(n.toFixed(digits));
const numeric = (v) => v == null || v === "" ? NaN : Number(v);
export function lastEligibleDate(instant, market) {
  const { date, clock } = localStamp(instant, market);
  return clock >= closing[market] ? date : shiftDate(date, -1);
}

function urlFor({ market, feed, end }) {
  if (market === "US") return "https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(feed) + "?interval=1d&range=5d";
  const dateParam = (x) => x.replaceAll("-", "");
  return "https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=" + encodeURIComponent(feed) +
    "&klt=101&fqt=0&beg=" + dateParam(shiftDate(end, -14)) + "&end=" + dateParam(end) +
    "&fields1=f1%2Cf2&fields2=f51%2Cf52%2Cf53%2Cf59";
}

function sourceFor({ market, symbol, feed, name }) {
  if (market === "US") return { label:"Yahoo Finance · 常规收盘", url:"https://finance.yahoo.com/quote/" + encodeURIComponent(feed) + "/history/" };
  if (symbol === "HSI" || symbol === "HSTECH") return { label:"恒生指数公司 · 交易日收盘", url:"https://www.hsi.com.hk/zh-cn/indexes/all-indexes/index-details/?seriesCode=" + symbol.toLowerCase() };
  const prefix = market === "HK" ? "hk" : feed.startsWith("1.") ? "sh" : "sz";
  return {
    label:"东方财富 · " + (name ? "指数" : "个股") + "收盘行情",
    url:"https://quote.eastmoney.com/" + (name ? "zs" : "") + prefix + symbol + ".html",
  };
}

// Only show a chart for five distinct, observed sessions. Never pad with today or interpolate.
function indexHistory(rows, includeHistory) {
  if (!includeHistory || rows.length < 5) return {};
  return { history: rows.slice(0, 5).reverse().map(([tradeDate, close]) => ({ tradeDate, close })) };
}

export function parseUsClose(raw, feed, end, asOf, includeHistory = false) {
  const d = raw?.chart?.result?.[0];
  if (!d?.timestamp || d.meta?.symbol !== feed) return null;
  const data = d.indicators?.quote?.[0]?.close ?? [];
  const bars = new Map(d.timestamp.flatMap((t,i) => {
    const price = numeric(data[i]);
    const date = localStamp(new Date(t*1000),"US").date;
    return price > 0 && date <= end ? [[date, round(price)]] : [];
  }));
  const reg = numeric(d.meta?.regularMarketTime);
  if (reg > 0 && reg*1000 <= +asOf) {
    const stamp = localStamp(new Date(reg*1000),"US");
    const price = numeric(d.meta?.regularMarketPrice);
    // Only a closing official regular-market quote can fill a missing current daily bar.
    if (stamp.clock >= closing.US && stamp.date <= end && !bars.has(stamp.date) && price > 0) {
      bars.set(stamp.date, round(price));
    }
  }
  const sorted = [...bars].sort(([a],[b]) => b.localeCompare(a));
  const [[tradeDate, close] = [], [, previous] = []] = sorted;
  if (!(close > 0 && previous > 0)) return null;
  return { tradeDate, close, changePct:round((close/previous-1)*100), ...indexHistory(sorted, includeHistory) };
}

export function parseEastmoneyClose(raw, feed, end, includeHistory = false) {
  if (raw?.data?.code !== feed.split(".")[1]) return null;
  const rows = (raw.data.klines ?? []).flatMap(line => {
    const [tradeDate,,px,pct] = line.split(",");
    const close = numeric(px), changePct = numeric(pct);
    return /^\d{4}-\d{2}-\d{2}$/.test(tradeDate) && tradeDate <= end && close > 0 && Number.isFinite(changePct)
      ? [{ tradeDate, close, changePct }] : [];
  });
  const sorted = [...new Map(rows.map(r => [r.tradeDate, r])).values()].sort((a,b) => b.tradeDate.localeCompare(a.tradeDate));
  return sorted.length ? { ...sorted[0], ...indexHistory(sorted.map(r => [r.tradeDate, r.close]), includeHistory) } : null;
}

export async function fetchAll(jobs) {
  if (process.platform === "win32") {
    const ps = fileURLToPath(new URL("./market-http.ps1",import.meta.url));
    const r = spawnSync("pwsh",["-NoProfile","-NonInteractive","-File",ps],{
      input:JSON.stringify(jobs.map(j=>j.url)), encoding:"utf8", windowsHide:true, timeout:50000, maxBuffer:8*1024*1024,
    });
    if (r.status === 0) {
      try { return new Map(JSON.parse(r.stdout).map(({url,data}) => [url,data])); } catch {}
    }
  }
  const result = new Map();
  for (let i=0;i<jobs.length;i+=6) {
    await Promise.all(jobs.slice(i,i+6).map(async ({url}) => {
      try {
        const response = await fetch(url,{headers:{Accept:"application/json","User-Agent":"Mozilla/5.0"},signal:AbortSignal.timeout(8000)});
        if (response.ok) result.set(url, await response.json());
      } catch {}
    }));
  }
  return result;
}

export async function fetchWithRetry(jobs) {
  const result=await fetchAll(jobs);
  const missing=jobs.filter(j=>!result.get(j.url));
  if(missing.length){
    const retry=await fetchAll(missing);
    for(const [url,data] of retry) if(data) result.set(url,data);
  }
  return result;
}

export async function captureMarketSnapshot(edition, warn = console.error) {
  const asOf = new Date(edition.asOf);
  const stocks = new Map();
  for (const {market,symbol} of [...edition.news.flatMap(n=>n.tickers), ...edition.tradePlans.map(p=>p.ticker),
    ...(edition.desk?.focus ?? []).flatMap(f=>f.peer ? [f.ticker,f.peer]:[f.ticker])]) {
    if (!Object.hasOwn(currency,market)) continue;
    const key = quoteKey({market,symbol}), canonical = key.slice(3);
    if (market !== "US" && !/^\d{5,6}$/.test(canonical)) continue;
    const feed = market === "US" ? canonical : market === "HK" ? "116."+canonical : (/^[569]/.test(canonical) ? "1." : "0.")+canonical;
    stocks.set(key,{market,symbol:canonical,feed});
  }
  const jobs = [...indexList,...stocks.values()].map(q=>{
    const end = lastEligibleDate(asOf,q.market);
    return { ...q, end, url:urlFor({...q,end}) };
  });
  const results = await fetchWithRetry(jobs);
  const snapshot = { asOf:edition.asOf, indices:[], stocks:[] };
  for (const job of jobs) {
    const { market, symbol, name, feed, end, url } = job;
    const raw = results.get(url);
    const history = !!name || !!edition.desk;
    const value = market === "US" ? parseUsClose(raw,feed,end,asOf,history) : parseEastmoneyClose(raw,feed,end,history);
    if (!value || value.tradeDate < shiftDate(end,-12)) { warn("暂无可核实收盘：" + quoteKey(job)); continue; }
    const quote = { market, symbol, ...value, source:sourceFor(job) };
    if (name) snapshot.indices.push({ ...quote, name });
    else snapshot.stocks.push({ ...quote, currency:currency[market] });
  }
  return snapshot.indices.length ? snapshot : null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const path = process.argv[2];
  const dest = process.argv[3] ?? path;
  if (!path || process.argv.length>4) throw new Error("用法：node scripts/capture-market.mjs EDITION_JSON [OUTPUT_JSON]");
  const edition = editionSchema.parse(JSON.parse(readFileSync(path,"utf8").replace(/^\uFEFF/,"")));
  const marketSnapshot = await captureMarketSnapshot(edition);
  if (!marketSnapshot) throw new Error("行情源未返回可核实收盘。原文件未修改。");
  const saved = editionSchema.parse({ ...edition, marketSnapshot });
  writeFileSync(dest, JSON.stringify(saved,null,2)+"\n","utf8");
  console.log(JSON.stringify({date:saved.date, indices:marketSnapshot.indices.length, stocks:marketSnapshot.stocks.length, asOf:marketSnapshot.asOf}));
}
