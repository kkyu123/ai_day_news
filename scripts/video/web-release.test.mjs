import { test } from "node:test";
import assert from "node:assert/strict";
import { addEditionVideo, editionVideoAssets, videoForEdition, videoIndexSchema } from "../../lib/edition-video.ts";
import { fingerprint } from "./editorial.mjs";
import { buildWebVideo, sha256 } from "./web-release.mjs";

const date = "2026-12-05", asOf = "2026-12-04T23:00:00.000Z";
const edition = { date, asOf, headline: "英伟达季报延期" };
const script = { edition: date, stories: [] };
const video = Buffer.from("....ftyp" + ".".repeat(56));
const poster = Buffer.alloc(64);
Buffer.from("89504e470d0a1a0a", "hex").copy(poster);
poster.write("IHDR", 12);
poster.writeUInt32BE(1080, 16);
poster.writeUInt32BE(1920, 20);
const report = {
  edition: date, status: "pass", outputSha256: sha256(video),
  editorial: { edition: date, status: "pass", inputs: fingerprint(edition, script) },
  media: {
    status: "pass", probe: {
      format: { size: String(video.length), duration: "145.63" },
      streams: [
        { codec_type: "video", codec_name: "h264", width: 1080, height: 1920 },
        { codec_type: "audio", codec_name: "aac" },
      ],
    },
  },
};
const input = { edition, script, report, video, poster, title: edition.headline };
const empty = { version: 1, items: [] };

test("只挂载与期号及截稿版本相符的成片", () => {
  const entry = buildWebVideo(input);
  assert.equal(entry.durationSeconds, 146);
  const index = addEditionVideo(empty, entry, [date]);
  assert.deepEqual(videoForEdition(index, edition), entry);
  assert.equal(videoForEdition(index, { ...edition, asOf: "2026-12-05T00:00:00.000Z" }), null);
  assert.equal(videoForEdition(index, { ...edition, date: "2026-12-04" }), null);
  assert.throws(() => addEditionVideo(empty, entry, ["2026-12-04"]));
  assert.deepEqual(addEditionVideo(index, entry, [date]), index);
});

test("换片保留旧期，资产路径按期号、年份和哈希绑定", () => {
  const entry = buildWebVideo(input);
  const past = { ...entry, date: "2026-12-04", editionAsOf: "2026-12-03T23:00:00.000Z" };
  const next = { ...entry, videoSha256: "f".repeat(64) };
  const index = addEditionVideo({ version: 1, items: [entry, past] }, next, [date, past.date]);
  assert.deepEqual(index.items, [next, past]);
  assert.equal(editionVideoAssets(next).videoUrl,
    "https://github.com/kkyu123/ai_day_news/releases/download/morning-brief-media-2026/ai-brief-2026-12-05-ffffffffffffffff.mp4");
  assert.throws(() => videoIndexSchema.parse({ version: 1, items: [next, entry] }));
  assert.throws(() => videoIndexSchema.parse({ version: 1, items: [{ ...next, videoSha256: "../../token" }] }));
});

test("拒绝同大小的不同视频、未审稿件、异期或不合规格封面", () => {
  const different = Buffer.from(video);
  different[12] = 7;
  assert.throws(() => buildWebVideo({ ...input, video: different }), /哈希/u);
  assert.throws(() => buildWebVideo({ ...input, edition: { ...edition, headline: "标题改过" } }), /同一份/u);
  assert.throws(() => buildWebVideo({ ...input, script: { edition: "2026-12-04" } }), /同一份/u);
  assert.throws(() => buildWebVideo({ ...input, poster: Buffer.alloc(64) }), /封面/u);
  assert.throws(() => buildWebVideo({ ...input, report: { ...report, status: "fail" } }), /QA/u);
});
