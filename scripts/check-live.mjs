import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { beijingDate,dateSchema,editionSchema } from "../lib/edition.ts";
import { bookSchema } from "../lib/review.ts";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
const site = "https://kkyu123.github.io/ai_day_news/";
export function releaseDelay(date, now=Date.now()){
  if (beijingDate(new Date(now))!==date) throw Error("定时发布仅限北京时间当天，过期稿件已停止");
  return Math.max(0,Date.parse(date+"T06:58:45+08:00")-now);
}
export async function morningGate(date,asOf){
  const ms=releaseDelay(date);
  if (Date.parse(asOf)>Date.now()) throw Error("截稿时间晚于当前时间");
  if (ms){
    console.log("晨报已通过校验，等待北京时间 06:58:45 提交，预留 Pages 构建时间。");
    await delay(ms);
  }
  releaseDelay(date);
}
export async function verifyLive(date,expected,book,load=fetch){
  dateSchema.parse(date);
  const read=async (path,html=false)=>{
    const res=await load(site+path,{headers:{"Cache-Control":"no-cache"},signal:AbortSignal.timeout(10000)});
    if(!res.ok) throw Error(path+" HTTP "+res.status);
    return html?res.text():res.json();
  };
  const [html,manifest,raw,review]=await Promise.all([
    read("?date="+date,true),read("editions/index.json"),read("editions/"+date+".json"),read("reviews/"+date+".json")
  ]);
  if(!html.includes('id="app"') || manifest?.dates?.[0]!==date) throw Error("公开首页或最新索引未更新");
  const live=editionSchema.parse(raw), actual=bookSchema.parse(review);
  if(live.date!==date || actual.date!==date || live.asOf!==actual.asOf || !live.desk)throw Error("公开版本不一致");
  if(expected && !isDeepStrictEqual(expected,live)) throw Error("公开稿件尚未同步");
  if(book && !isDeepStrictEqual(book,actual)) throw Error("公开复盘尚未同步");
  return {url:site+"?date="+date,verifiedAt:new Date().toISOString(),asOf:live.asOf};
}
export async function waitForPages(edition,book){
  let message="";
  for(let i=0;i<12;i++){
    try{return await verifyLive(edition.date,edition,book);}
    catch(e){message=e.message;if(i<11) await delay(12000);}
  }
  throw Error("源稿已提交，但 Pages 公开核验超时。请检查构建，勿重复推送。"+message);
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try { console.log(JSON.stringify(await verifyLive(process.argv[2]??beijingDate()))); }
  catch(e) {console.error(e.message);process.exitCode=1;}
}
