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
const input = args.filter(arg => arg !== "--dry-run");
if (input.length !== 1) {
  console.error("用法：npm run publish:edition -- <当期 JSON 路径> [--dry-run]");
  process.exit(64);
}

function gh(parts, json) {
  const result = spawnSync("gh", ["api", "--hostname", "github.com", ...parts, ...(json ? ["--input", "-"] : [])], {
    input: json ? JSON.stringify(json) : undefined, encoding: "utf8", maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, GH_PROMPT_DISABLED: "1" },
  });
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
  if (dryRun) {
    console.log(JSON.stringify({ dryRun: true, date: edition.date, news: edition.news.length, plans: edition.tradePlans.length, hasMarketSnapshot: Boolean(edition.marketSnapshot) }));
    return;
  }
  const oid = head();
  const old = remote(indexPath, oid);
  if (!Array.isArray(old.dates) || old.dates.length > 366) throw new Error("仓库晨报索引无效");
  const dates = old.dates.map(value => dateSchema.parse(value));
  const previous = dates.includes(edition.date) ? editionSchema.parse(remote(path, oid)) : null;
  if (previous) {
    if (previous.asOf > edition.asOf) throw new Error("远端已经有截稿时间更晚的同日内容");
    if (previous.asOf === edition.asOf) {
      if (!edition.marketSnapshot && previous.marketSnapshot) edition = editionSchema.parse({ ...edition, marketSnapshot: previous.marketSnapshot });
      if (JSON.stringify(previous) !== JSON.stringify(edition)) throw new Error("同一截稿时间已有不同稿件；修订时标注新的截稿时间");
      const deployed = editionSchema.parse(remote(publishPath, oid));
      if (JSON.stringify(deployed) !== JSON.stringify(edition) || JSON.stringify(remote(publishIndex, oid)) !== JSON.stringify(old)) {
        throw new Error("仓库源数据与 Pages 发布目录不一致");
      }
      console.log(JSON.stringify({ unchanged: true, date: edition.date, commit: oid }));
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
  const query = "mutation PublishEdition($input: CreateCommitOnBranchInput!) {createCommitOnBranch(input:$input){commit{oid url}}}";
  const result = gh(["graphql"], { query, variables: { input: {
    branch: { repositoryNameWithOwner: repo, branchName: branch },
    expectedHeadOid: oid, message: { headline: "Publish AI brief " + edition.date },
    fileChanges: { additions: [add(path, edition), add(indexPath, manifest), add(publishPath, edition), add(publishIndex, manifest)] },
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
  console.log(JSON.stringify({ committed: true, date: edition.date, news: saved.news.length, plans: saved.tradePlans.length,
    indices:saved.marketSnapshot?.indices.length ?? 0, stocks:saved.marketSnapshot?.stocks.length ?? 0,
    commit:commit.oid, url:commit.url }));
}

try { await publish(); } catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
