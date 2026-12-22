import { editionSchema, type TradePlan, type Perspective } from "./edition.ts";

// The reader still accepts old issues. Apply the shorter copy budget at publication only.
export const guideLaunch = "2026-12-20";
export const publishSchema = editionSchema.superRefine((issue, ctx) => {
  if (issue.date < guideLaunch) return;
  const check = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
  const short = (text: string, limit: number, ...path: (string | number)[]) => {
    if (text.length > limit) check(path, "简读内容限 " + limit + " 字，补充信息请放进详情");
  };
  if (issue.date >= "2026-12-23" || issue.desk) {
    if (!issue.desk) check(["desk"],"请按新版跟踪本期两只重点股票和以往建议");
    issue.news.forEach((n,i) => { if (!n.grade) check(["news",i,"grade"],"请标明新闻重要程度 S / A / B / C"); });
    for (const item of issue.desk?.focus ?? []) {
      const stock=issue.marketSnapshot?.stocks.find(q=>q.market===item.ticker.market && q.symbol===item.ticker.symbol);
      const index=issue.marketSnapshot?.indices.find(i=>i.market===item.ticker.market && i.symbol===item.benchmark);
      if (!stock || !index || stock.tradeDate!==index.tradeDate) check(["marketSnapshot"],"重点股票和对照指数需有同一交易日的常规收盘");
    }
    for (const p of issue.tradePlans) {
      if (issue.news.find(n=>n.id===p.guide?.newsId)?.grade==="C") check(["tradePlans"],"前沿研究不得直接生成交易计划");
    }
  }
  short(issue.headline, 36, "headline");
  short(issue.summary, 125, "summary");
  issue.news.forEach((story, i) => {
    if (!story.stage) check(["news", i, "stage"], "请说明事情进展到哪一步");
    short(story.title, 46, "news", i, "title");
    short(story.fact, 112, "news", i, "fact");
    short(story.why, 88, "news", i, "why");
    short(story.watch, 66, "news", i, "watch");
  });
  issue.tradePlans.forEach((plan, i) => {
    const path = ["tradePlans", i, "guide"];
    if (!plan.guide) return check(path, "请分别给还没买和已经持有的读者写建议，并关联新闻");
    const { entry, holding } = plan.guide;
    if (plan.action !== "long" && !plan.guide.entryCheck) {
      check([...path, "entryCheck"], "加仓、减持、做空条件不适合直接套给未持有人，请单写何时重新考虑入场");
    }
    if (entry.reason === holding.reason) check(path, "两种持仓情况需要分别说明");
    if (/^(?:先|建议|继续|考虑|分批|适当)?(?:持有|加仓|减仓|减持|清仓|卖出|止损)/u.test(entry.label)) {
      check([...path, "entry", "label"], "还没买的读者没有可调整的仓位");
    }
    for (const view of ["entry", "holding"] as const) {
      const { label, reason } = plan.guide[view];
      if (/^(?:立即|现在|直接|马上|马上就|建议|分批|可以)?(?:买入|卖出|做多|做空|加仓|减仓|减持|清仓|抄底|建仓)/u.test(label)
        || /(?:稳赚|必涨|必跌|无风险收益|保证收益|满仓买入)/u.test(label + reason)) {
        check([...path, view], "待确认的计划要说清当前怎么等，买卖动作只放在条件中");
      }
    }
    if (plan.action === "short" && (!plan.risk.includes("借券") || !plan.risk.includes("逼空"))) {
      check(["tradePlans", i, "risk"], "做空情景应明确借券与逼空风险");
    }
    short(plan.trigger, 115, "tradePlans", i, "trigger");
    short(plan.invalidation, 90, "tradePlans", i, "invalidation");
    short(plan.risk, 90, "tradePlans", i, "risk");
  });
});

// Never infer a present-day order from a direction, price move, or archived conditional action.
export function currentView(plan: TradePlan, view: Perspective) {
  return plan.guide?.[view] ?? {
    label: plan.state === "review" ? "先复核" : "等条件",
    reason: plan.rationale,
  };
}

export function planId(plan: TradePlan) {
  return "plan-" + plan.ticker.market + "-" + plan.ticker.symbol;
}

export function planState(plan: TradePlan) {
  return plan.state === "review" ? "需再核实" : "条件未确认";
}
