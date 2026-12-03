import { constants } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { z } from "zod";
import { dateSchema } from "../../lib/edition.ts";
import { requireReleaseQa } from "./douyin.mjs";
import { run } from "./process.mjs";

export const coverSize={width:1080,height:1920};
const line=n=>z.string().trim().min(1).max(n).refine(s=>!/[\p{Cc}\p{Zl}\p{Zp}]/u.test(s),"封面字段须为单行");
const schema=z.object({
  edition:dateSchema,
  lead:line(12),
  figure:line(12),
  context:line(24),
  tone:z.enum(["up","down","neutral"]).default("neutral"),
  detail:z.object({label:line(14),figure:line(14),context:line(24)}).strict(),
}).strict();
const esc=s=>String(s).replace(/[&<>"']/gu,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const ink="#14342b", teal="#154537", soft="#3c6255";
const palette={up:"#126a50",down:"#ae333a",neutral:ink};

const em=s=>[...s].reduce((n,c)=>n+(/\s/u.test(c)?0.4:/[MW%@]/u.test(c)?1.02:/[0-9−+\u2248]/u.test(c)?0.70:/[A-Za-z]/u.test(c)?0.76:/[.·:]/u.test(c)?0.36:1.02),0);
const text=(x,y,s,size,{fill=ink,anchor="start",span=920,weight=700}={})=>{
  const fs=Math.min(size,Math.floor(span/Math.max(1,em(s))));
  return '<text x="'+x+'" y="'+y+'" font-family="Microsoft YaHei" font-size="'+fs+'" font-weight="'+weight+
    '" fill="'+fill+'" text-anchor="'+anchor+'" xml:space="preserve">'+esc(s)+'</text>';
};

export function buildDouyinCover({spec,report,videoBytes}) {
  const date=requireReleaseQa(report,videoBytes);
  const s=schema.parse(spec);
  if(s.edition!==date) throw new Error("封面期号与成片 QA 期号不一致。");
  // All headline text and the two key metrics fit a centered square crop.
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="'+coverSize.width+'" height="'+coverSize.height+'" viewBox="0 0 1080 1920">',
    '<defs>',
    '<linearGradient id="paper" x1="0%" y1="0%" x2="95%" y2="100%"><stop stop-color="#fcfff5"/><stop offset="1" stop-color="#dcefe5"/></linearGradient>',
    '<linearGradient id="forest" x2="100%" y2="80%"><stop stop-color="#12392d"/><stop offset="1" stop-color="#206449"/></linearGradient>',
    '</defs>',
    '<rect width="1080" height="1920" fill="url(#paper)"/>',
    '<g fill="none" stroke="#71b69c" stroke-width="2" opacity=".36"><circle cx="1108" cy="609" r="330"/><circle cx="1108" cy="609" r="274"/><circle cx="1108" cy="609" r="217"/><path d="M746 610h334M929 407v406"/></g>',
    '<g fill="#73ae96"><circle cx="928" cy="609" r="5"/><circle cx="850" cy="610" r="4"/><circle cx="974" cy="520" r="3"/></g>',
    '<rect x="78" y="443" width="56" height="56" rx="17" fill="#14342b"/>',
    '<path d="M89 481l11-12 8 6 15-16" fill="none" stroke="#b5ecd0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
    text(154,487,"AI 股市晨报",42,{span:505}),
    text(999,487,s.edition.slice(5).replace("-","."),41,{anchor:"end",span:140,fill:soft}),
    '<path d="M78 533h924" fill="none" stroke="#83b09b" stroke-width="3"/>',
    text(72,682,s.lead,114,{span:910}),
    text(63,915,s.figure,218,{fill:palette[s.tone],span:905}),
    text(81,990,s.context,37,{fill:soft,span:908,weight:600}),
    '<rect x="78" y="1060" width="924" height="357" rx="42" fill="url(#forest)"/>',
    '<g fill="none" stroke="#9fdec1" stroke-width="3.5" stroke-linecap="round" opacity=".46">'+
      '<rect x="779" y="1174" width="150" height="130" rx="21"/><rect x="805" y="1199" width="98" height="80" rx="12"/>'+
      '<path d="M779 1203h-19m19 34h-19m19 34h-19m169-68h18m-18 34h18m-18 34h18m-130-97v-16m34 16v-16m35 16v-16m-69 145v16m34-16v16m35-16v16"/>'+
      '</g>',
    text(126,1168,s.detail.label,56,{fill:"#f8fff8",span:610}),
    text(119,1298,s.detail.figure,96,{fill:"#b4f2cf",span:620}),
    text(127,1370,s.detail.context,32,{fill:"#d7eddf",span:740,weight:600}),
    '</svg>',
  ].join("\n");
}

async function main() {
  const {values}=parseArgs({options:{
    video:{type:"string"},qa:{type:"string"},spec:{type:"string"},out:{type:"string"},help:{type:"boolean"},
  }});
  if(values.help) {
    console.log("npm run cover:douyin -- --video <成片MP4> --qa <qa-report.json> --spec <封面JSON> --out <PNG>");
    return;
  }
  if(!values.video||!values.qa||!values.spec||!values.out) {
    throw new Error("请填写 --video、--qa、--spec 和 --out。");
  }
  const video=resolve(values.video),out=resolve(values.out);
  if(extname(video).toLowerCase()!==".mp4"||extname(out).toLowerCase()!==".png") {
    throw new Error("成片使用 MP4，封面输出为 PNG。");
  }
  const [file,report,spec]=await Promise.all([
    stat(video),readFile(values.qa,"utf8").then(JSON.parse),readFile(values.spec,"utf8").then(JSON.parse),
  ]);
  if(!file.isFile()) throw new Error("请选择已通过 QA 的成片文件。");
  const svg=buildDouyinCover({spec,report,videoBytes:file.size});
  const root=resolve("work");
  await mkdir(root,{recursive:true});
  const dir=await mkdtemp(join(root,"douyin-cover-"));
  await writeFile(join(dir,"cover.svg"),svg,"utf8");
  await run("magick",["-background","white","cover.svg","-alpha","off","-strip","PNG24:cover.png"],{cwd:dir});
  const info=(await run("magick",["identify","-ping","-format","%m %w %h","cover.png"],{cwd:dir})).trim();
  if(info!=="PNG "+coverSize.width+" "+coverSize.height) throw new Error("封面图片规格校验失败："+info);
  await copyFile(join(dir,"cover.png"),out,constants.COPYFILE_EXCL);
  console.log(JSON.stringify({edition:report.edition,out,width:coverSize.width,height:coverSize.height}));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  main().catch(error=>{console.error(error.message);process.exitCode=1;});
}
