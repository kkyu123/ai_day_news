import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dateSchema } from "../lib/edition.ts";
import { publishSchema } from "../lib/reader.ts";
import { videoIndexPath, videoIndexSchema } from "../lib/edition-video.ts";

const folder = new URL("../public/editions/", import.meta.url);
const readJson = (name) => JSON.parse(readFileSync(new URL(name, folder), "utf8").replace(/^\uFEFF/,""));
const {dates} = readJson("index.json");
assert.ok(Array.isArray(dates) && dates.length > 0 && dates.length <= 366, "Manifest must contain 1–366 dates");
assert.deepEqual(dates, [...new Set(dates.map((date) => dateSchema.parse(date)))].sort().reverse(), "Dates must be unique, newest first");
for (const date of dates) {
  const edition = publishSchema.parse(readJson(date + ".json"));
  assert.equal(edition.date, date, "File date and edition date must agree");
}
const videos = videoIndexSchema.parse(JSON.parse(readFileSync(new URL("../public/" + videoIndexPath, import.meta.url), "utf8")));
console.log("Verified video index: " + videos.items.length + " attached issue(s)");
console.log("Verified " + dates.length + " edition(s), latest " + dates[0]);
