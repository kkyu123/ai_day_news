import { z } from "zod";
import { beijingDate, dateSchema } from "./edition.ts";

export const videoRepository = "kkyu123/ai_day_news";
export const videoIndexPath = "videos/index.json";
const sha = z.string().regex(/^[a-f0-9]{64}$/u);

export const editionVideoSchema = z.object({
  date: dateSchema,
  editionAsOf: z.string().datetime({ offset: true }).transform(value => new Date(value).toISOString()),
  title: z.string().trim().min(1).max(60).refine(value => !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)),
  durationSeconds: z.number().int().min(1).max(1200),
  videoSha256: sha,
  posterSha256: sha,
}).strict().refine(value => beijingDate(value.editionAsOf) === value.date, "视频对应的截稿日与期号不一致");

export const videoIndexSchema = z.object({
  version: z.literal(1),
  items: z.array(editionVideoSchema).max(366),
}).strict().refine(({ items }) => items.every((item, i) => i === 0 || items[i - 1].date > item.date),
  "视频期号必须唯一、按日倒序");

export type EditionVideo = z.output<typeof editionVideoSchema>;
export type VideoIndex = z.output<typeof videoIndexSchema>;
export type EditionIdentity = { date: string; asOf: string };

export function videoForEdition(index: VideoIndex, edition: EditionIdentity): EditionVideo | null {
  return index.items.find(item => item.date === edition.date && item.editionAsOf === edition.asOf) ?? null;
}

export function addEditionVideo(index: VideoIndex, video: EditionVideo, dates: string[]): VideoIndex {
  const allowed = new Set(dates);
  if (!allowed.has(video.date)) throw new Error("请先发布同一期网站晨报。");
  const items = [video, ...index.items.filter(item => item.date !== video.date && allowed.has(item.date))]
    .sort((a, b) => b.date.localeCompare(a.date));
  return videoIndexSchema.parse({ version: 1, items });
}

export function editionVideoAssets(video: EditionVideo) {
  const tag = "morning-brief-media-" + video.date.slice(0, 4);
  const root = "https://github.com/" + videoRepository + "/releases/download/" + tag + "/";
  const stem = "ai-brief-" + video.date + "-";
  const mp4 = stem + video.videoSha256.slice(0, 16) + ".mp4";
  const png = stem + video.posterSha256.slice(0, 16) + ".png";
  return { tag, mp4, png, videoUrl: root + mp4, posterUrl: root + png };
}
