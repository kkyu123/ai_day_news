import { createHash } from "node:crypto";

export const reviewChecks = {
  sourcesAndNumbers:"逐段对照原文，核对出处、数字、单位及同比或环比。",
  timeAndQuotes:"核对日期、时区、交易日；区分常规收盘和随后披露，未把股价变化当作新闻结果。",
  logicAndScope:"保留责任主体、先后关系和计划范围；区分听证、样品、签约和已实现。",
  spokenFlow:"逐句读稿并对照字幕和画面顺序；删去空转场，大盘留在片尾。",
};

function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (v!==null && typeof v==="object") {
    return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));
  }
  return v;
}

export function fingerprint(edition,script) {
  return "sha256:"+createHash("sha256").update(JSON.stringify(canonical({edition,script}))).digest("hex");
}

export function prepareEditorial(edition,script,project) {
  const byId = new Map(edition.news.map(n=>[n.id,n]));
  return {
    version:1,
    edition:project.date,
    inputs:fingerprint(edition,script),
    status:"pending",
    reviewer:"",
    reviewedAt:"",
    checks:Object.fromEntries(Object.keys(reviewChecks).map(k=>[k,false])),
    sections:project.scenes.map(s=>({id:s.id,status:"pending",note:""})),
    checklist:reviewChecks,
    evidence:project.scenes.map(({id,kind,lane,headline,metrics,note,beats,quotes,afterClose,indices})=>({
      id,kind,lane,headline,metrics,note,beats,quotes,afterClose,indices,article:byId.get(id),
    })),
  };
}

const validNote=v=>typeof v==="string"&&v.trim().length>=4&&v.length<=600;

export function requireEditorial(edition,script,project,review) {
  if (review?.version!==1 || review.edition!==project.date || review.inputs!==fingerprint(edition,script)) {
    throw new Error("编辑 QA 记录缺失或与当前数据、口播不匹配；请重新生成并审校。");
  }
  if(review.status!=="pass" || typeof review.reviewer!=="string" || !review.reviewer.trim() ||
      review.reviewer.length>80 || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/u.test(review.reviewedAt) ||
      !Number.isFinite(Date.parse(review.reviewedAt))) {
    throw new Error("编辑 QA 尚未通过：需要填写审核人和 UTC 审核时间。");
  }
  for(const check of Object.keys(reviewChecks)) {
    if (review.checks?.[check]!==true) throw new Error("编辑 QA 检查未通过："+reviewChecks[check]);
  }
  if(!Array.isArray(review.sections)||review.sections.length!==project.scenes.length) {
    throw new Error("编辑 QA 记录必须覆盖开场、全部新闻和大盘。");
  }
  const sections=project.scenes.map((s,i)=>{
    const mark=review.sections[i];
    if(mark?.id!==s.id||mark.status!=="pass"||!validNote(mark.note)) {
      throw new Error("编辑 QA 缺少该段通过记录和具体备注："+s.id);
    }
    return {id:s.id,status:mark.status,note:mark.note.trim()};
  });
  return {
    status:"pass",edition:project.date,inputs:review.inputs,
    reviewer:review.reviewer.trim(),reviewedAt:review.reviewedAt,
    checks:Object.fromEntries(Object.keys(reviewChecks).map(k=>[k,true])),
    sections,
  };
}
