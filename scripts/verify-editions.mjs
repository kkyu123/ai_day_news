import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dateSchema } from "../lib/edition.ts";
import { bookSchema,rollBook } from "../lib/review.ts";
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
  if (edition.desk) {
    const book=bookSchema.parse(readJson("../reviews/"+date+".json"));
    assert.equal(book.date,date);
    assert.equal(book.asOf,edition.asOf);
    const priorDate=dates[dates.indexOf(date)+1];
    if(priorDate){
      const prior=publishSchema.parse(readJson(priorDate+".json"));
      const previous=prior.desk?bookSchema.parse(readJson("../reviews/"+prior.date+".json")):undefined;
      const expected=rollBook(edition,prior,previous);
      assert.equal(book.rows.length,expected.rows.length);
      expected.rows.forEach((r,i)=>{
        const row=book.rows[i];
        assert.deepEqual(JSON.parse(JSON.stringify({...row,points:row.points.slice(0,r.points.length)})),JSON.parse(JSON.stringify(r)));
      });
    }
  }
}
const videos = videoIndexSchema.parse(JSON.parse(readFileSync(new URL("../public/" + videoIndexPath, import.meta.url), "utf8")));
console.log("Verified video index: " + videos.items.length + " attached issue(s)");
console.log("Verified " + dates.length + " edition(s), latest " + dates[0]);
