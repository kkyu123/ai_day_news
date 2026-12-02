import React from "react";
import { createRoot } from "react-dom/client";
import { z } from "zod";
import Dashboard from "../app/dashboard";
import { beijingDate, dateSchema, editionSchema, type DashboardData } from "../lib/edition";
import "../app/globals.css";
import "../app/glass.css";
import "../app/market.css";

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

async function loadEdition(requested?: string): Promise<DashboardData> {
  const { dates } = manifestSchema.parse(await getJson("index.json"));
  const date = requested || dates[0];
  if (!date || !dates.includes(date)) return { ...empty, dates };
  const edition = editionSchema.parse(await getJson(date + ".json"));
  if (edition.date !== date) throw new Error("edition_date_mismatch");
  return { dates, edition, publishedAt: null };
}

const root = createRoot(document.querySelector("#app")!);
const requested = new URL(location.href).searchParams.get("date");
const initialSelected = dateSchema.safeParse(requested).success ? requested! : "";
loadEdition(initialSelected || undefined).then(
  (initial) => root.render(<Dashboard initial={initial} initialSelected={initialSelected} today={beijingDate()} unavailable={false} loadEdition={loadEdition}/>),
  () => root.render(<Dashboard initial={empty} initialSelected={initialSelected} today={beijingDate()} unavailable={true} loadEdition={loadEdition}/>),
);
