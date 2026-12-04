import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, stat, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { isDeepStrictEqual } from "node:util";
import { setTimeout } from "node:timers/promises";
import { editionSchema, dateSchema } from "../lib/edition.ts";
import { addEditionVideo, editionVideoAssets, videoIndexPath, videoIndexSchema, videoRepository } from "../lib/edition-video.ts";
import { buildWebVideo, sha256 } from "./video/web-release.mjs";
import { fingerprint } from "./video/editorial.mjs";

const branch = "main";
const resource = "repos/" + videoRepository + "/";
const sourceIndex = "public/" + videoIndexPath;
const pagesIndex = "docs/" + videoIndexPath;

function github(args, input, acceptMissing = false) {
  const run = spawnSync("gh", args, {
    input: input ? JSON.stringify(input) : undefined, encoding: "utf8", maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, GH_PROMPT_DISABLED: "1", GIT_TERMINAL_PROMPT: "0" },
  });
  if (run.error || run.status !== 0) {
    if (acceptMissing && /HTTP 404\b/u.test(run.stderr)) return null;
    throw new Error((run.stderr || run.error?.message || "GitHub 请求失败").trim());
  }
  return run.stdout.trim();
}

const api = (endpoint, missing = false) =>
  JSON.parse(github(["api", "--hostname", "github.com", endpoint], undefined, missing) ?? "null");
const head = () => api(resource + "git/ref/heads/" + branch).object.sha;
function remoteJson(file, oid) {
  const item = api(resource + "contents/" + file + "?ref=" + oid);
  if (item.encoding !== "base64") throw new Error("GitHub 文件格式错误：" + file);
  return JSON.parse(Buffer.from(item.content, "base64").toString("utf8"));
}
const readIndex = (file, oid) => videoIndexSchema.parse(remoteJson(file, oid));
const fileBody = (path, index) =>
  ({ path, contents: Buffer.from(JSON.stringify(index, null, 2) + "\n").toString("base64") });

function stateAt(oid, entry, script, inputs) {
  const dates = remoteJson("public/editions/index.json", oid).dates.map(d => dateSchema.parse(d));
  if (!dates.includes(entry.date)) throw new Error("本期晨报仍未发布，视频索引未改动。");
  const issue = editionSchema.parse(remoteJson("public/editions/" + entry.date + ".json", oid));
  if (issue.asOf !== entry.editionAsOf || fingerprint(issue, script) !== inputs) {
    throw new Error("远端晨报已更新或与成片稿件不符，保持原有视频链接不变。");
  }
  const source = readIndex(sourceIndex, oid);
  if (!isDeepStrictEqual(source, readIndex(pagesIndex, oid))) throw new Error("视频索引与 Pages 发布副本不一致。");
  return { source, next: addEditionVideo(source, entry, dates) };
}

function releaseFor(tag, oid) {
  const path = resource + "releases/tags/" + tag;
  let release = api(path, true);
  if (!release) {
    try {
      github(["release", "create", tag, "--repo", videoRepository, "--target", oid, "--latest=false",
        "--title", "AI 股市晨报媒体 · " + tag.slice(-4),
        "--notes", "GitHub Pages 各期晨报使用的已审校成片与封面。原始稿件及音频缓存不在此发布。"]);
    } catch (error) {
      release = api(path, true);
      if (!release) throw error;
    }
    release ??= api(path);
  }
  if (release.draft || release.prerelease) throw new Error("媒体 Release 不是正式的公开版本：" + tag);
  return release;
}

function readAssets(releaseId) {
  const pages = JSON.parse(github(["api", "--hostname", "github.com", "--paginate", "--slurp",
    resource + "releases/" + releaseId + "/assets?per_page=100"]));
  return new Map(pages.flat().map(asset => [asset.name, asset]));
}

async function verifyDelivery(asset, item) {
  if (asset?.state !== "uploaded" || asset.size !== item.bytes.length ||
      asset.browser_download_url !== item.url || (asset.digest && asset.digest !== "sha256:" + item.sha)) {
    throw new Error("Release 文件与本地审核成品不一致：" + item.name);
  }
  for (let i = 0; i < 3; i++) {
    try {
      const headers = asset.digest ? { Range: "bytes=0-31" } : {};
      const response = await fetch(item.url, { headers, signal: AbortSignal.timeout(16000) });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const body = Buffer.from(await response.arrayBuffer());
      if (response.status === 206 && asset.digest) {
        if (response.headers.get("content-range") !== "bytes 0-31/" + item.bytes.length ||
            !body.equals(item.bytes.subarray(0, 32))) throw new Error("Range 内容不一致");
      } else {
        if (body.length !== item.bytes.length || sha256(body) !== item.sha) throw new Error("公开文件校验和不一致");
      }
      return;
    } catch (error) {
      if (i === 2) throw new Error("公开媒体链接暂未通过校验：" + item.name + "（" + error.message + "）");
      await setTimeout(2500);
    }
  }
}

async function loadBinary(file, maximum) {
  const path = resolve(file);
  const info = await stat(path);
  if (!info.isFile() || info.size < 1 || info.size > maximum) throw new Error("本地成品大小越界或不是文件：" + path);
  return readFile(path);
}
const json = async file => JSON.parse((await readFile(resolve(file), "utf8")).replace(/^\uFEFF/u, ""));

async function main() {
  const { values } = parseArgs({ options: {
    video: { type: "string" }, poster: { type: "string" }, qa: { type: "string" },
    edition: { type: "string" }, script: { type: "string" }, title: { type: "string" },
    "dry-run": { type: "boolean" }, help: { type: "boolean" },
  } });
  if (values.help) {
    console.log("npm run publish:video -- --edition <晨报JSON> --script <口播JSON> --qa <成片QA> --video <MP4> --poster <PNG> --title <标题> [--dry-run]");
    return;
  }
  for (const key of ["video", "poster", "qa", "edition", "script", "title"]) {
    if (!values[key]) throw new Error("缺少 --" + key);
  }
  const [rawEdition, script, report, video, poster] = await Promise.all([
    json(values.edition), json(values.script), json(values.qa),
    loadBinary(values.video, 128 * 1024 * 1024), loadBinary(values.poster, 5 * 1024 * 1024),
  ]);
  const edition = editionSchema.parse(rawEdition);
  const entry = buildWebVideo({ edition, script, report, title: values.title, video, poster });
  const names = editionVideoAssets(entry);
  if (values["dry-run"]) {
    console.log(JSON.stringify({ dryRun: true, date: entry.date, duration: entry.durationSeconds, tag: names.tag,
      video: names.mp4, poster: names.png }));
    return;
  }

  let oid = head();
  let state = stateAt(oid, entry, script, report.editorial.inputs);
  if (api("repos/" + videoRepository).private) throw new Error("仓库 Release 不公开，网站未挂载视频。");
  const parent = releaseFor(names.tag, oid);
  const items = [
    { name: names.mp4, url: names.videoUrl, sha: entry.videoSha256, bytes: video },
    { name: names.png, url: names.posterUrl, sha: entry.posterSha256, bytes: poster },
  ];
  let assets = readAssets(parent.id);
  const needed = items.filter(item => !assets.has(item.name));
  if (needed.length) {
    if (assets.size + needed.length > 1000) throw new Error("本年度媒体 Release 已达资产上限。");
    const temp = await mkdtemp(join(tmpdir(), "ai-day-news-media-"));
    const files = needed.map(item => join(temp, item.name));
    try {
      for (let i = 0; i < needed.length; i++) await writeFile(files[i], needed[i].bytes, { flag: "wx" });
      try {
        github(["release", "upload", names.tag, ...files, "--repo", videoRepository]);
      } catch (error) {
        assets = readAssets(parent.id);
        if (needed.some(item => !assets.has(item.name))) throw error;
      }
      assets = readAssets(parent.id);
    } finally {
      await Promise.all(files.map(file => rm(file, { force: true })));
      await rmdir(temp).catch(() => {});
    }
  }
  await Promise.all(items.map(item => verifyDelivery(assets.get(item.name), item)));

  const query = "mutation AttachVideo($input: CreateCommitOnBranchInput!) {createCommitOnBranch(input:$input){commit{oid url}}}";
  for (let attempt = 0; attempt < 2; attempt++) {
    if (isDeepStrictEqual(state.source, state.next)) {
      console.log(JSON.stringify({ unchanged: true, date: entry.date, commit: oid, videoUrl: names.videoUrl }));
      return;
    }
    let commit;
    try {
      const result = JSON.parse(github(["api", "--hostname", "github.com", "graphql", "--input", "-"], {
        query, variables: { input: {
          branch: { repositoryNameWithOwner: videoRepository, branchName: branch },
          expectedHeadOid: oid, message: { headline: "Attach AI brief video " + entry.date },
          fileChanges: { additions: [fileBody(sourceIndex, state.next), fileBody(pagesIndex, state.next)] },
        } },
      }));
      commit = result.data?.createCommitOnBranch?.commit;
      if (!commit?.oid) throw new Error("GitHub 未返回视频索引提交编号。");
    } catch (error) {
      const current = head();
      if (attempt || current === oid) throw error;
      oid = current;
      state = stateAt(oid, entry, script, report.editorial.inputs);
      continue;
    }
    if (!isDeepStrictEqual(readIndex(sourceIndex, commit.oid), state.next) ||
        !isDeepStrictEqual(readIndex(pagesIndex, commit.oid), state.next)) throw new Error("远端视频索引读回不一致。");
    console.log(JSON.stringify({ committed: true, date: entry.date, commit: commit.oid, videoUrl: names.videoUrl, indexUrl: "https://kkyu123.github.io/ai_day_news/" + videoIndexPath }));
    return;
  }
}

try { await main(); } catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
