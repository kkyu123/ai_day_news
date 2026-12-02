import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { editionSchema, quoteKey } from "../lib/edition.ts";
import {
  defaultNewsFilters, findStories, readNewsQuery, recentIssueDates, readWatchlist, sourceRole, writeNewsQuery,
} from "../lib/news-filter.ts";

const readIssue = date => editionSchema.parse(JSON.parse(readFileSync(new URL("../public/editions/" + date + ".json", import.meta.url), "utf8")));
const current = readIssue("2026-12-02");
const archived = readIssue("2026-11-28");
const withFilters = filters => ({ ...defaultNewsFilters, ...filters });
const ids = rows => rows.map(row => row.item.id);

test("keyword, market, topic, impact and first-party source combine", () => {
  assert.deepEqual(ids(findStories([current], withFilters({
    query: "昇腾", market: "CN", sector: "芯片与算力", direction: "mixed", source: "primary",
  }))), ["deepseek-deepinfer-ascend-production-open-source"]);
  assert.equal(findStories([current], withFilters({ query: "昇腾", market: "HK" })).length, 0);
  assert.equal(findStories([current], withFilters({ query: "昇腾", direction: "down" })).length, 0);
});

test("ticker search supports Chinese stock codes, exchange suffixes and full-width input", () => {
  assert.deepEqual(ids(findStories([current], withFilters({ query: "９９８８．ＨＫ" }))),
    ["stepfun-step5-alibaba-model-studio"]);
  assert.deepEqual(ids(findStories([current], withFilters({ query: "００００３４.SZ" }))),
    ["deepseek-deepinfer-ascend-production-open-source"]);
  assert.equal(findStories([current], withFilters({ query: "nvda" })).length, 5);
  assert.equal(findStories([current], withFilters({ query: "Step5" })).length, 1);
});

test("source role is conservative for shared platforms and legacy media", () => {
  assert.equal(sourceRole({ label: "媒体转述", url: "https://www.ithome.com/1/035/314.htm" }), "media");
  assert.equal(sourceRole({ label: "开发者说", url: "https://github.com/user/notes/blob/main/a.md" }), "other");
  assert.equal(sourceRole({ label: "源文献", url: "https://publisher.example/work.pdf", kind: "primary" }), "primary");
  assert.equal(sourceRole(current.news[0].sources[0]), "primary");
  assert.ok(findStories([archived], withFilters({ source: "media" })).some(row => row.item.id === "guangdong-compute-plan"));
  assert.ok(!findStories([archived], withFilters({ source: "primary" })).some(row => row.item.id === "guangdong-compute-plan"));
  assert.ok(!findStories([current], withFilters({ source: "multiple" })).some(row => row.item.id === "netapp-flash-revenue-and-guidance"));
});

test("the archive searches actual editions without pulling future stories", () => {
  assert.deepEqual(recentIssueDates(["2026-12-02", "2026-11-28"], "2026-11-28"), ["2026-11-28"]);
  const dates = [...Array(9)].map((_, i) => "2026-12-" + String(i + 1).padStart(2, "0"));
  assert.equal(recentIssueDates(dates, "2026-12-08").length, 7);
  assert.deepEqual(recentIssueDates(["2026-12-02"], ""), []);
  const [old] = findStories([archived, current], withFilters({ query: "美团" }));
  assert.equal(old.edition.date, "2026-11-28");
  assert.equal(old.edition.marketSnapshot, undefined);
});

test("duplicate event ids collapse to the latest version, but distinct events sharing a stock stay separate", () => {
  const changed = { ...archived, news: [{ ...current.news[0], title: "往期版本" }, ...archived.news] };
  const rows = findStories([changed, current], withFilters({ query: "NVDA" }));
  const deepseek = rows.find(row => row.item.id === current.news[0].id);
  assert.equal(deepseek.edition.date, current.date);
  assert.deepEqual(deepseek.previousDates, [archived.date]);
  assert.ok(rows.some(row => row.item.id === "nvidia-fleet-intelligence-for-neoclouds"));
});

test("saved watchlist uses market and symbol together and rejects invalid input", () => {
  const raw = JSON.stringify([
    { market: "HK", symbol: "9988", name: "阿里巴巴" },
    { market: "HK", symbol: "09988", name: "阿里巴巴" },
    { market: "US", symbol: "NVDA", name: "英伟达" },
    { market: "US", symbol: "<invalid>", name: "无效" },
  ]);
  assert.deepEqual(readWatchlist(raw).map(quoteKey), ["HK:09988", "US:NVDA"]);
  assert.deepEqual(readWatchlist("{malformed"), []);
  const watched = new Set(["US:NVDA"]);
  assert.equal(findStories([current], withFilters({ market: "CN", watchedOnly: true }), watched).length, 0);
  assert.equal(findStories([current], withFilters({ market: "US", watchedOnly: true }), watched).length, 5);
});

test("URL filters round-trip without changing the issue date or sharing the watchlist", () => {
  const params = new URLSearchParams("date=2026-12-02");
  const filters = withFilters({ query: "all", market: "US", source: "primary", watchedOnly: true });
  writeNewsQuery(params, filters, "recent", "list");
  assert.equal(params.get("date"), "2026-12-02");
  assert.equal(params.get("q"), "all");
  assert.deepEqual(readNewsQuery(params), { filters: { ...filters, watchedOnly: false }, range: "recent", view: "list" });
  writeNewsQuery(params, defaultNewsFilters, "issue", "cards");
  assert.equal(params.toString(), "date=2026-12-02");
});
