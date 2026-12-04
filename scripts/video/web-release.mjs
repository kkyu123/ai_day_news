import { createHash } from "node:crypto";
import { editionVideoSchema } from "../../lib/edition-video.ts";
import { requireReleaseQa } from "./douyin.mjs";
import { fingerprint } from "./editorial.mjs";

export const sha256 = buffer => createHash("sha256").update(buffer).digest("hex");

export function buildWebVideo({ edition, script, report, title, video, poster }) {
  const date = requireReleaseQa(report, video.length);
  if (edition.date !== date || script.edition !== date || report.editorial.inputs !== fingerprint(edition, script)) {
    throw new Error("网站晨报、口播与编辑 QA 未对应同一份稿件。");
  }
  const videoSha256 = sha256(video);
  if (report.outputSha256 !== videoSha256 || video.toString("ascii", 4, 8) !== "ftyp") {
    throw new Error("成片内容与 QA 哈希不符，或不是 MP4。");
  }
  const streams = report.media.probe.streams;
  if (!Array.isArray(streams) ||
      !streams.some(s => s.codec_type === "video" && s.codec_name === "h264" && s.width === 1080 && s.height === 1920) ||
      !streams.some(s => s.codec_type === "audio" && s.codec_name === "aac")) {
    throw new Error("网站播放器需要审校通过的 1080×1920 H.264/AAC 成片。");
  }
  if (poster.length < 33 || poster.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
      poster.toString("ascii", 12, 16) !== "IHDR" || poster.readUInt32BE(16) !== 1080 || poster.readUInt32BE(20) !== 1920) {
    throw new Error("请使用 1080×1920 PNG 封面。");
  }
  return editionVideoSchema.parse({
    date, editionAsOf: edition.asOf, title,
    durationSeconds: Math.round(Number(report.media.probe.format.duration)),
    videoSha256, posterSha256: sha256(poster),
  });
}
