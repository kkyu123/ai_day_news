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
  up: "利好", down: "利空", mixed: "分化",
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

const newsSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(64),
  sourceDate: dateSchema,
  title: line(105),
  fact: line(420),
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

const tradePlanSchema = z.object({
  action: z.enum(tradeActions),
  state: z.enum(tradeStates),
  ticker: tickerSchema,
  horizon: z.enum(horizons),
  rationale: line(280),
  trigger: line(260),
  invalidation: line(240),
  risk: line(220),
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
  if (new Set(edition.tradePlans.map(({ ticker }) => ticker.market + ":" + ticker.symbol)).size !== edition.tradePlans.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["tradePlans"], message: "同一标的每期只保留一项交易计划" });
  }
});

export type Edition = z.output<typeof editionSchema>;
export type NewsItem = Edition["news"][number];
export type Direction = NewsItem["direction"];
export type Market = NewsItem["tickers"][number]["market"];
export type TradePlan = Edition["tradePlans"][number];
export type TradeAction = TradePlan["action"];
export type DashboardData = {
  dates: string[];
  edition: Edition | null;
  publishedAt: string | null;
};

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
