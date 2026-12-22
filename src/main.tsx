import React from "react";
import { createRoot } from "react-dom/client";
import { z } from "zod";
import Dashboard from "../app/dashboard";
import { beijingDate, dateSchema, editionSchema, type DashboardData } from "../lib/edition";
import { videoForEdition, videoIndexPath, videoIndexSchema, type EditionIdentity } from "../lib/edition-video";
import "../app/globals.css";
import "../app/glass.css";
import "../app/market.css";
import "../app/news-desk.css";
import "../app/edition-video.css";
import "../app/investor.css";

const base = new URL("./editions/", location.href);
const manifestSchema = z.object({ dates: z.array(dateSchema).max(366) }).strict();
const empty: DashboardData = { dates: [], edition: null, publishedAt: null };

async function getJson(file: string): Promise<unknown> {
  const response = await fetch(new URL(file, base), {
    cache: "no-cache", signal: AbortSignal.timeout(12000), headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error("edition_read_failed");
  return response.json();
}

async function readIssue(date: string) {
  const edition = editionSchema.parse(await getJson(date + ".json"));
  if (edition.date !== date) throw new Error("edition_date_mismatch");
  return edition;
}

async function loadEdition(requested?: string): Promise<DashboardData> {
  const { dates } = manifestSchema.parse(await getJson("index.json"));
  const date = requested || dates[0];
  if (!date || !dates.includes(date)) return { ...empty, dates };
  return { dates, edition: await readIssue(date), publishedAt: null };
}

async function loadVideo(edition: EditionIdentity, signal: AbortSignal) {
  const response = await fetch(new URL(videoIndexPath, location.href), {
    cache: "no-cache", signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error("video_index_read_failed");
  return videoForEdition(videoIndexSchema.parse(await response.json()), edition);
}

const root = createRoot(document.querySelector("#app")!);
const requested = new URL(location.href).searchParams.get("date");
const initialSelected = dateSchema.safeParse(requested).success ? requested! : "";
loadEdition(initialSelected || undefined).then(
  (initial) => root.render(<Dashboard initial={initial} initialSelected={initialSelected} today={beijingDate()} unavailable={false} loadEdition={loadEdition} loadArchive={readIssue} loadVideo={loadVideo}/>),
  () => root.render(<Dashboard initial={empty} initialSelected={initialSelected} today={beijingDate()} unavailable={true} loadEdition={loadEdition} loadArchive={readIssue} loadVideo={loadVideo}/>),
);
