import { z } from "zod";

export const markets = ["US", "CN", "HK", "OTHER"] as const;
export const directions = ["up", "down", "mixed"] as const;
export const sectors = ["芯片与算力", "云与模型", "数据中心与电力", "AI 应用", "政策与市场"] as const;
export const horizons = ["下一交易日", "未来 1–3 个月"] as const;
export const tradeActions = ["add", "reduce", "long", "short"] as const;
export const tradeStates = ["waiting", "review"] as const;

export const marketLabel: Record<(typeof markets)[number], string> = {
  US: "美股", CN: "A 股", HK: "港股", OTHER: "其他市场",
};
export const directionLabel: Record<(typeof directions)[number], string> = {
  up: "利多", down: "利空", mixed: "分化",
};
export const tradeLabel: Record<(typeof tradeActions)[number], string> = {
  add: "加仓", reduce: "减持", long: "做多", short: "做空",
};

export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}, "需要有效的日期（YYYY-MM-DD）");

const line = (max: number) => z.string().trim().min(1).max(max);
const sourceSchema = z.object({
  label: line(70),
  kind: z.enum(["primary", "media"]).optional(),
  url: z.string().max(1200).refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  }, "需要 HTTPS 原文网址"),
}).strict();

const tickerSchema = z.object({
  symbol: z.string().trim().min(1).max(24).regex(/^[A-Z0-9._-]+$/),
  name: line(40),
  market: z.enum(markets),
}).strict();

const quoteMarkets = ["US", "CN", "HK"] as const;
const currencies = ["USD", "CNY", "HKD"] as const;
const currencyForMarket = { US: "USD", CN: "CNY", HK: "HKD" } as const;
const quotedSession = {
  symbol: tickerSchema.shape.symbol,
  market: z.enum(quoteMarkets),
  tradeDate: dateSchema,
  close: z.number().finite().positive(),
  changePct: z.number().finite().min(-100),
  source: sourceSchema,
};
const closingBar = z.object({
  tradeDate: dateSchema, close: z.number().finite().positive(),
}).strict();
const indexQuoteSchema = z.object({
  ...quotedSession, name: line(40), history: z.array(closingBar).length(5).optional(),
}).strict().superRefine((quote, ctx) => {
  const rows = quote.history;
  if (!rows) return;
  if (rows.some((row, i) => i > 0 && rows[i - 1].tradeDate >= row.tradeDate) ||
      rows.at(-1)?.tradeDate !== quote.tradeDate || rows.at(-1)?.close !== quote.close) {
    ctx.addIssue({ code: "custom", path: ["history"], message: "五日走势须按不同交易日升序排列，末点与当期收盘一致" });
  }
});
const stockQuoteSchema = z.object({ ...quotedSession, currency: z.enum(currencies), history: z.array(closingBar).length(5).optional() }).strict().superRefine((q, ctx) => {
  if (q.history && (q.history.at(-1)?.tradeDate !== q.tradeDate || q.history.at(-1)?.close !== q.close ||
      q.history.some((r,i,a) => i && r.tradeDate <= a[i-1].tradeDate))) {
    ctx.addIssue({ code:"custom", message:"个股走势日期或收盘价错误" });
  }
});
const marketSnapshotSchema = z.object({
  asOf: z.string().datetime({ offset: true }).transform((value) => new Date(value).toISOString()),
  indices: z.array(indexQuoteSchema).min(1).max(24),
  stocks: z.array(stockQuoteSchema).max(80),
}).strict();

// The desk contains public research only. Holdings live exclusively in the browser.
export const grades = ["S", "A", "B", "C"] as const;
const evidence = z.array(sourceSchema).min(1).max(6);
const multiple = z.number().finite().positive();
const ratio = z.number().finite();
const valuationSchema = z.object({
  session: dateSchema, period: dateSchema,
  forwardPE: multiple.nullable(), ps: multiple.nullable(),
  forwardHistory: z.array(z.object({ year: z.number().int(), value: multiple }).strict()).max(10),
  growth: ratio.nullable(), margin: ratio.nullable(), fcf: ratio.nullable(),
  high52: multiple.nullable(), takeaway: line(130), sources: evidence,
}).strict();
export const shifts = ["better", "flat", "worse", "unknown"] as const;
const shiftSchema = z.enum(shifts);
const focusSchema = z.object({
  ticker: tickerSchema, benchmark: line(24), peer: tickerSchema.optional(),
  stance: line(12), headline: line(68), short: line(28), outlook: shiftSchema,
  movement: line(160), risk: line(80), next: line(96),
  axes: z.array(z.object({ label: line(14), shift: shiftSchema, note: line(115) }).strict()).min(1).max(8),
  valuation: valuationSchema.optional(), gap: line(100).optional(), sources: evidence,
}).strict();
export const states = ["waiting","met","void","expired","unknown"] as const;
export const checkSchema = z.object({
  since: dateSchema, ticker: tickerSchema, action: z.enum(tradeActions),
  status: z.enum(states), reason: line(140), source: sourceSchema, metOn: dateSchema.optional(),
}).strict();
const deskSchema = z.object({
  focus: z.array(focusSchema).min(2).max(6),
  checks: z.array(checkSchema).max(60),
  flows: z.object({ date:dateSchema, text:line(104), source:sourceSchema }).strict().optional(),
}).strict();
export type Focus = z.output<typeof focusSchema>;
export type Check = z.output<typeof checkSchema>;
export type Grade = typeof grades[number];

const newsSchema = z.object({
  grade: z.enum(grades).optional(),
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(64),
  sourceDate: dateSchema,
  title: line(105),
  fact: line(420),
  stage: line(12).optional(),
  detail: line(260).optional(),
  direction: z.enum(directions),
  sector: z.enum(sectors),
  tickers: z.array(tickerSchema).min(1).max(8),
  why: line(360),
  watch: line(250),
  sources: z.array(sourceSchema).min(1).max(5),
}).strict();

const recommendationSchema = z.object({
  horizon: z.enum(horizons),
  target: line(100),
  action: line(180),
  trigger: line(200),
  risk: line(180),
}).strict();

const perspectiveSchema = z.object({
  label: line(8),
  reason: line(62),
}).strict();

const tradePlanSchema = z.object({
  since: dateSchema.optional(),
  action: z.enum(tradeActions),
  state: z.enum(tradeStates),
  ticker: tickerSchema,
  horizon: z.enum(horizons),
  rationale: line(280),
  trigger: line(260),
  invalidation: line(240),
  risk: line(220),
  guide: z.object({
    newsId: newsSchema.shape.id, entry: perspectiveSchema, holding: perspectiveSchema,
    entryCheck: line(120).optional(),
  }).strict().optional(),
  sources: z.array(sourceSchema).min(1).max(4),
}).strict();

const calendarSchema = z.object({
  date: dateSchema,
  title: line(90),
  focus: line(160),
  source: sourceSchema,
}).strict();

export const editionSchema = z.object({
  date: dateSchema,
  asOf: z.string().datetime({ offset: true }).transform((value) => new Date(value).toISOString()),
  headline: line(85),
  summary: line(420),
  note: line(200).optional(),
  news: z.array(newsSchema).max(10),
  recommendations: z.array(recommendationSchema).max(3),
  tradePlans: z.array(tradePlanSchema).max(8).default([]),
  calendar: z.array(calendarSchema).max(8),
  marketSnapshot: marketSnapshotSchema.optional(),
  desk: deskSchema.optional(),
}).strict().superRefine((edition, ctx) => {
  if (beijingDate(edition.asOf) !== edition.date) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["asOf"], message: "截稿时间必须属于当期的北京时间日期" });
  }
  if (new Set(edition.news.map((item) => item.id)).size !== edition.news.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["news"], message: "新闻 ID 重复" });
  }
  for (const [index, item] of edition.news.entries()) {
    if (item.sourceDate > edition.date) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["news", index, "sourceDate"], message: "来源日期晚于本期日期" });
    }
  }
  if (edition.news.length < 10 && !edition.note) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["note"], message: "不足 10 条时需说明覆盖范围和原因" });
  }
  if (!edition.news.length && edition.recommendations.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["recommendations"], message: "没有可核实要闻时不要生成投资建议" });
  }
  if (!edition.news.length && edition.tradePlans.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["tradePlans"], message: "没有可核实要闻时不要生成交易计划" });
  }
  if (new Set(edition.tradePlans.map(({ ticker }) => quoteKey(ticker))).size !== edition.tradePlans.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["tradePlans"], message: "同一标的每期只保留一项交易计划" });
  }
  for (const [i, plan] of edition.tradePlans.entries()) {
    if (!plan.guide) continue;
    const story = edition.news.find(item => item.id === plan.guide?.newsId);
    if (!story?.tickers.some(ticker => quoteKey(ticker) === quoteKey(plan.ticker))) {
      ctx.addIssue({ code: "custom", path: ["tradePlans", i, "guide", "newsId"], message: "建议须关联同一期、同市场和股票代码的新闻" });
    }
  }
  const snapshot = edition.marketSnapshot;
  if (edition.desk) {
    const rows = edition.desk.focus;
    const reject = (message: string) => ctx.addIssue({ code:"custom", path:["desk"], message });
    if (new Set(rows.map(f=>quoteKey(f.ticker))).size !== rows.length ||
        rows.slice(0,2).map(f=>quoteKey(f.ticker)).join() !== "US:NVDA,US:ANT") reject("重点跟踪首两项应为 NVDA、ANT，标的不重复");
    if(edition.desk.flows && edition.desk.flows.date>edition.date)reject("资金数据日期晚于本期");
    for (const f of rows) {
      if (f.ticker.market !== "US") reject("本版重点估值以美元计价，仅限美股");
      if (!f.valuation && !f.gap) reject("估值缺失时说明原因");
      const v=f.valuation;
      const q=snapshot?.stocks.find(q=>quoteKey(q)===quoteKey(f.ticker));
      if (v && (v.period>v.session || v.session>edition.date || (q && (v.session!==q.tradeDate || (v.high52!==null && v.high52<q.close))) ||
          v.forwardHistory.some((r,i,a)=>r.year>Number(v.session.slice(0,4)) || (i>0 && r.year<=a[i-1].year)))) reject("估值日期、历史样本或高点与收盘不符");
      if (f.peer && (f.peer.market!==f.ticker.market || quoteKey(f.peer)===quoteKey(f.ticker))) reject("同行应为同市场另一只股票");
    }
    for (const c of edition.desk.checks) {
      if(c.since>=edition.date || (c.status==="met")!==!!c.metOn || (c.metOn && (c.metOn<c.since || c.metOn>edition.date))) reject("复核必须追溯到更早期号，只有已满足才写交易日");
    }
  }
  if(edition.tradePlans.some(p=>p.since && p.since >= edition.date))
    ctx.addIssue({code:"custom",message:"延续计划须填更早的首次期号"});
  if (snapshot) {
    if (snapshot.asOf !== edition.asOf) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["marketSnapshot", "asOf"], message: "行情快照须与本期截稿时间一致" });
    }
    for (const kind of ["indices", "stocks"] as const) {
      const quotes = snapshot[kind];
      const seen = new Set<string>();
      for (const [i, quote] of quotes.entries()) {
        const path = ["marketSnapshot", kind, i];
        const key = quoteKey(quote);
        if (seen.has(key)) ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: "行情标的重复" });
        seen.add(key);
        if (quote.tradeDate > edition.date) ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: "交易日不可晚于本期日期" });
        if ("currency" in quote && quote.currency !== currencyForMarket[quote.market]) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: "价格币种需匹配上市市场" });
        }
      }
    }
  }
});

export type Edition = z.output<typeof editionSchema>;
export type NewsItem = Edition["news"][number];
export type Direction = NewsItem["direction"];
export type Market = NewsItem["tickers"][number]["market"];
export type TradePlan = Edition["tradePlans"][number];
export type Perspective = "entry" | "holding";
export type TradeAction = TradePlan["action"];
export type MarketSnapshot = NonNullable<Edition["marketSnapshot"]>;
export type StockQuote = MarketSnapshot["stocks"][number];
export type DashboardData = {
  dates: string[];
  edition: Edition | null;
  publishedAt: string | null;
};

export function quoteKey({ market, symbol }: { market: Market; symbol: string }): string {
  return market + ":" + (market === "HK" && /^\d+$/.test(symbol) ? symbol.padStart(5, "0") : symbol);
}

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai",
});

export function beijingDate(value: Date | string = new Date()): string {
  const parts = dayFormatter.formatToParts(typeof value === "string" ? new Date(value) : value);
  return ["year", "month", "day"].map((type) => parts.find((part) => part.type === type)?.value).join("-");
}

export function beijingClock(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Shanghai",
  }).format(new Date(value));
}
