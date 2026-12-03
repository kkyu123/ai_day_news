import { readFile, stat, writeFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { dateSchema } from "../../lib/edition.ts";

export function requireReleaseQa(report,videoBytes) {
  const size=Number(report?.media?.probe?.format?.size);
  if (!dateSchema.safeParse(report?.edition).success || report.status!=="pass" ||
      report.editorial?.status!=="pass" || report.editorial.edition!==report.edition || report.media?.status!=="pass") {
    throw new Error("抖音发布材料需使用本期通过编辑与成片 QA 的报告。");
  }
  if (!Number.isSafeInteger(size) || size<=0 || size!==videoBytes) {
    throw new Error("视频大小与 QA 报告不一致，请选择同一成片。");
  }
  return report.edition;
}

export function buildDouyinCopy({title,tags,report,videoBytes}) {
  requireReleaseQa(report,videoBytes);
  const clean=typeof title==="string"?title.trim():"";
  if (!clean || [...clean].length>30 || /[\p{Cc}\p{Zl}\p{Zp}#]/u.test(clean)) {
    throw new Error("请填写 30 字以内的单行标题，话题单独填写。");
  }
  if (!Array.isArray(tags) || tags.length<1 || tags.length>5) {
    throw new Error("按项目约定填写 1 至 5 个相关话题标签。");
  }
  const normalized=tags.map(t=>String(t).trim().replace(/^#/u,""));
  if (normalized.some(t=>!/^[\p{L}\p{N}_]{1,30}$/u.test(t)) ||
      new Set(normalized.map(t=>t.normalize("NFKC").toLowerCase())).size!==normalized.length) {
    throw new Error("标签须为不重复的单个话题，使用文字、数字或下划线。");
  }
  return "标题："+clean+"\n\n话题：点击「#添加话题」，逐项搜索并点选候选话题。\n"+normalized.join("\n")+"\n";
}

async function main() {
  const {values}=parseArgs({options:{
    video:{type:"string"},qa:{type:"string"},title:{type:"string"},
    tag:{type:"string",multiple:true},out:{type:"string"},help:{type:"boolean"},
  }});
  if (values.help) {
    console.log("npm run release:douyin -- --video <成片MP4> --qa <qa-report.json> --title <标题> --tag <话题> [--tag <话题>] --out <发布文案TXT>");
    return;
  }
  if (!values.video||!values.qa||!values.title||!values.tag||!values.out) {
    throw new Error("请填写 --video、--qa、--title、--tag 和 --out。");
  }
  const video=resolve(values.video),out=resolve(values.out);
  if (extname(video).toLowerCase()!==".mp4" || extname(out).toLowerCase()!==".txt") {
    throw new Error("成片须为 MP4，发布文案须为 TXT。");
  }
  const [file,raw]=await Promise.all([stat(video),readFile(values.qa,"utf8")]);
  if (!file.isFile()) throw new Error("请选择已通过 QA 的成片文件。");
  const report=JSON.parse(raw);
  const copy=buildDouyinCopy({title:values.title,tags:values.tag,report,videoBytes:file.size});
  await writeFile(out,copy,{encoding:"utf8",flag:"wx"});
  console.log(JSON.stringify({edition:report.edition,out,qa:"pass"}));
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  main().catch(error=>{console.error(error.message);process.exitCode=1;});
}
