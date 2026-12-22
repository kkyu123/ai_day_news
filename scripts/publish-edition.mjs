import { localReview,makeReview } from "./reviews.mjs";
import { bookSchema,reviewStart } from "../lib/review.ts";
import { morningGate,waitForPages } from "./check-live.mjs";
import { isDeepStrictEqual } from "node:util";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { editionSchema, dateSchema } from "../lib/edition.ts";
import { publishSchema } from "../lib/reader.ts";
import { captureMarketSnapshot } from "./capture-market.mjs";

const repo = "kkyu123/ai_day_news";
const branch = "main";
const folder = "public/editions/";
const indexPath = folder + "index.json";
const publishFolder = "docs/editions/";
const publishIndex = publishFolder + "index.json";
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const morning=args.includes("--morning");
const input = args.filter(arg => arg !== "--dry-run" && arg !== "--morning");
if (input.length !== 1) {
  console.error("用法：npm run publish:edition -- <当期 JSON 路径> [--dry-run] [--morning]");
  process.exit(64);
}

function gh(parts, json) {
  const run = () => spawnSync("gh", ["api", "--hostname", "github.com", ...parts, ...(json ? ["--input", "-"] : [])], {
    input: json ? JSON.stringify(json) : undefined, encoding: "utf8", maxBuffer: 8 * 1024 * 1024,
    timeout:30000, windowsHide:true, env: { ...process.env, GH_PROMPT_DISABLED: "1" },
  });
  let result=run();
  // Never replay a mutation on a network error: read back HEAD first.
  if(!json && (result.error || result.status!==0)) result=run();
  if (result.error || result.status !== 0) throw new Error((result.stderr || result.error?.message || "GitHub API 请求失败").trim());
  return JSON.parse(result.stdout);
}
const head = () => gh(["repos/" + repo + "/git/ref/heads/" + branch]).object.sha;
const remote = (path, ref) => {
  const item = gh(["repos/" + repo + "/contents/" + path + "?ref=" + ref]);
  if (item.encoding !== "base64" || typeof item.content !== "string") throw new Error("无效的仓库文件：" + path);
  return JSON.parse(Buffer.from(item.content, "base64").toString("utf8"));
};
const add = (path, content) => ({ path, contents: Buffer.from(JSON.stringify(content, null, 2) + "\n").toString("base64") });

async function publish() {
  const raw = readFileSync(input[0]);
  if (raw.length > 96 * 1024) throw new Error("晨报 JSON 超过 96 KiB");
  const json = JSON.parse(raw.toString("utf8").replace(/^\uFEFF/,""));
  let edition = publishSchema.parse(json);
  if (!Object.hasOwn(json, "tradePlans")) throw new Error("新一期必须明确包含 tradePlans 数组");
  const path = folder + edition.date + ".json";
  const publishPath = publishFolder + edition.date + ".json";
  const reviewPath="public/reviews/"+edition.date+".json";
  const liveReview="docs/reviews/"+edition.date+".json";
  if (dryRun) {
    const review=edition.desk?await localReview(edition):undefined;
    console.log(JSON.stringify({ dryRun: true, date: edition.date, reviews:review?.rows.length, news: edition.news.length, plans: edition.tradePlans.length, hasMarketSnapshot: Boolean(edition.marketSnapshot) }));
    return;
  }
  if(morning) await morningGate(edition.date,edition.asOf);
  const oid = head();
  const old = remote(indexPath, oid);
  if (!Array.isArray(old.dates) || old.dates.length > 366) throw new Error("仓库晨报索引无效");
  const dates = old.dates.map(value => dateSchema.parse(value));
  if(edition.desk && dates[0]>edition.date)throw Error("复盘采用按期追加，禁止覆盖历史期号");
  const previous = dates.includes(edition.date) ? editionSchema.parse(remote(path, oid)) : null;
  if (previous) {
    if(previous.desk && (!isDeepStrictEqual(previous.tradePlans,edition.tradePlans) ||
         !isDeepStrictEqual(previous.desk.checks,edition.desk?.checks)))throw Error("已经发布的条件与复核须保留原样，在下一期更正");
    if (previous.asOf > edition.asOf) throw new Error("远端已经有截稿时间更晚的同日内容");
    if (previous.asOf === edition.asOf) {
      if (!edition.marketSnapshot && previous.marketSnapshot) edition = editionSchema.parse({ ...edition, marketSnapshot: previous.marketSnapshot });
      if (JSON.stringify(previous) !== JSON.stringify(edition)) throw new Error("同一截稿时间已有不同稿件；修订时标注新的截稿时间");
      const deployed = editionSchema.parse(remote(publishPath, oid));
      if (JSON.stringify(deployed) !== JSON.stringify(edition) || JSON.stringify(remote(publishIndex, oid)) !== JSON.stringify(old)) {
        throw new Error("仓库源数据与 Pages 发布目录不一致");
      }
      let published;
      if(edition.desk){
        const book=bookSchema.parse(remote(reviewPath,oid));
        if(!isDeepStrictEqual(book,bookSchema.parse(remote(liveReview,oid))))throw Error("复盘目录不同步");
        published=await waitForPages(edition,book);
      }
      console.log(JSON.stringify({ unchanged: true, date: edition.date, commit: oid, published }));
      return;
    }
  }
  const manifest = { dates: [...new Set([...dates, edition.date])].sort().reverse().slice(0,366) };
  if (!manifest.dates.includes(edition.date)) throw new Error("稿件日期早于能在看板展示的最旧一期");
  if (!edition.marketSnapshot) {
    try {
      const marketSnapshot = await captureMarketSnapshot(edition);
      if (marketSnapshot) edition = editionSchema.parse({ ...edition, marketSnapshot });
      else console.error("行情源未提供可核实收盘；本期将显示行情缺失。");
    } catch (error) {
      console.error("采集行情失败，本期未附行情快照：" + (error instanceof Error ? error.message : String(error)));
    }
  }
  const additions=[add(path, edition), add(indexPath, manifest), add(publishPath, edition), add(publishIndex, manifest)];
  let review;
  if(edition.desk){
    const prior=dates.find(d=>d<edition.date);
    const last=editionSchema.parse(remote(folder+prior+".json",oid));
    const oldBook=prior>=reviewStart?bookSchema.parse(remote("public/reviews/"+prior+".json",oid)):undefined;
    review=await makeReview(edition,last,oldBook);
    if(Buffer.byteLength(JSON.stringify(review,null,2))>975000) throw Error("复盘文件接近单次读取上限，请先归档");
    additions.push(add(reviewPath,review),add(liveReview,review));
  }
  const query = "mutation PublishEdition($input: CreateCommitOnBranchInput!) {createCommitOnBranch(input:$input){commit{oid url}}}";
  const result = gh(["graphql"], { query, variables: { input: {
    branch: { repositoryNameWithOwner: repo, branchName: branch },
    expectedHeadOid: oid, message: { headline: "Publish AI brief " + edition.date },
    fileChanges: { additions },
  } } });
  const commit = result.data?.createCommitOnBranch?.commit;
  if (!commit?.oid) throw new Error("GitHub 未返回提交编号");
  const saved = editionSchema.parse(remote(path, commit.oid));
  const savedIndex = remote(indexPath, commit.oid);
  const deployed = editionSchema.parse(remote(publishPath, commit.oid));
  if (JSON.stringify(saved) !== JSON.stringify(edition) || JSON.stringify(deployed) !== JSON.stringify(edition) ||
      !savedIndex.dates.includes(edition.date) || JSON.stringify(remote(publishIndex, commit.oid)) !== JSON.stringify(savedIndex)) {
    throw new Error("远端读回核验不一致");
  }
  let published;
  if(review){
    for(const file of [reviewPath,liveReview]){
      const actual=bookSchema.parse(remote(file,commit.oid));
      if(JSON.stringify(actual)!==JSON.stringify(review)) throw Error("复盘读回不一致："+file);
    }
    published=await waitForPages(edition,JSON.parse(JSON.stringify(review)));
  }
  console.log(JSON.stringify({ committed: true, published, date: edition.date, news: saved.news.length, plans: saved.tradePlans.length,
    indices:saved.marketSnapshot?.indices.length ?? 0, stocks:saved.marketSnapshot?.stocks.length ?? 0,
    commit:commit.oid, url:commit.url }));
}

try { await publish(); } catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
