import { z } from "zod";
import { dateSchema, editionSchema, marketLabel } from "../../lib/edition.ts";

const line = (n) => z.string().trim().min(1).max(n);
const region = z.enum(["US", "CN", "HK"]);
const symbol = line(24).regex(/^[A-Z0-9._-]+$/);
const beats = z.array(z.tuple([line(180), line(80)])).min(1).max(8);
const story = z.object({
  id: line(64),
  label: line(38),
  lane: line(32).optional(),
  headline: line(32),
  metrics: z.array(z.tuple([line(36), line(20)])).min(1).max(2),
  note: line(42).optional(),
  afterClose: z.object({ market:region, tradeDate:dateSchema }).strict().optional(),
  beats,
}).strict();
const supplementary = z.object({
  market: z.literal("OTHER"),
  symbol,
  close: z.number().finite().positive(),
  changePct: z.number().finite().min(-100),
  currency: z.enum(["USD", "CNY", "HKD", "JPY", "EUR", "GBP", "TWD", "KRW"]),
  tradeDate: dateSchema,
  source: z.object({
    label: line(70),
    url: z.string().max(1200).refine((s) => {
      try {
        const u = new URL(s);
        return u.protocol === "https:" && !u.username && !u.password;
      } catch {
        return false;
      }
    }, "请填写 HTTPS 行情来源"),
  }).strict(),
}).strict();
const scriptSchema = z.object({
  edition: dateSchema,
  title: line(100),
  opening: beats,
  stories: z.array(story).max(10),
  markets: z.array(z.object({
    market: region,
    codes: z.array(symbol).min(1).max(4),
    focus: symbol.optional(),
    beats,
  }).strict()).max(24).default([]),
  supplementalQuotes: z.array(supplementary).max(32).default([]),
}).strict();

const marketOrder = ["US", "CN", "HK"];
const key = ({ market, symbol }) => market + ":" + symbol;

export function buildProject(rawEdition, rawScript) {
  const edition = editionSchema.parse(rawEdition);
  const script = scriptSchema.parse(rawScript);
  if (script.edition !== edition.date) throw new Error("口播稿日期和晨报数据日期不同。");
  const news = new Map(edition.news.map(n => [n.id, n]));
  const allTickers = new Set(edition.news.flatMap(n => n.tickers.map(key)));
  const stockMap = new Map((edition.marketSnapshot?.stocks ?? []).map(q => [key(q), q]));
  for (const q of script.supplementalQuotes) {
    if (q.tradeDate > edition.date || !allTickers.has(key(q)) || stockMap.has(key(q))) {
      throw new Error("补充行情重复、与本期无关或使用了未来日期：" + key(q));
    }
    stockMap.set(key(q), q);
  }

  const seen = new Set();
  const stories = script.stories.map(s => {
    const n = news.get(s.id);
    if (!n || seen.has(s.id)) throw new Error("新闻 ID 不存在或重复：" + s.id);
    if (s.afterClose && (s.afterClose.tradeDate>edition.date || !n.tickers.some(t=>t.market===s.afterClose.market))) {
      throw new Error("盘后事件须注明本期已结束的交易日及关联市场："+s.id);
    }
    seen.add(s.id);
    const quotes = n.tickers.map(t => stockMap.get(key(t))).filter(Boolean);
    return { ...s, lane: s.lane ?? n.sector, kind: "story", direction: n.direction, sources: n.sources,
      quotes: quotes.slice(0, 2), otherQuoteCount: Math.max(0, quotes.length - 2) };
  });
  if (seen.size !== news.size) throw new Error("口播稿必须覆盖本期的全部新闻。");

  const indexMap = new Map((edition.marketSnapshot?.indices ?? []).map(q => [key(q), q]));
  const grouped = [...script.markets].sort((a,b) => marketOrder.indexOf(a.market) - marketOrder.indexOf(b.market));
  const pageCounts = new Map();
  const covered = new Set();
  const markets = grouped.map(m => {
    const indices = m.codes.map(symbol => {
      const id = key({ market:m.market, symbol });
      const q = indexMap.get(id);
      if (!q || covered.has(id)) throw new Error("大盘指数不在本期行情中或重复：" + id);
      covered.add(id);
      return q;
    });
    if (m.focus && !m.codes.includes(m.focus)) throw new Error("强调的指数不在该页：" + m.focus);
    const count = (pageCounts.get(m.market) ?? 0) + 1;
    pageCounts.set(m.market, count);
    return {
      ...m, id: "market-" + m.market.toLowerCase() + (count === 1 ? "" : "-" + count),
      kind: "market", headline: marketLabel[m.market] + "收盘", lane: "大盘 · " + marketLabel[m.market], indices,
    };
  });
  if (covered.size !== indexMap.size) {
    throw new Error("大盘需覆盖行情快照中的所有指数，缺少：" + [...indexMap.keys()].filter(k => !covered.has(k)).join("、"));
  }
  const opening = { id:"open", kind:"open", beats:script.opening, storyCount:stories.length };
  return { date: edition.date, title: script.title, scenes: [opening, ...stories, ...markets] };
}
