import { mkdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { sampleRate } from "./timeline.mjs";
import { run } from "./process.mjs";

const voiceId = "Chinese (Mandarin)_Warm_Bestie";
const model = "speech-2.8-turbo";
export const clipTasks = scenes => scenes.flatMap(s=>s.beats.map(([text],beat)=>({id:s.id,beat,text})));
const identity = c=>JSON.stringify([c.id,c.beat,c.text]);
const within = (base,path) => {
  const r = relative(base,path);
  return !!r && !isAbsolute(r) && r!==".." && !r.startsWith(".."+sep);
};

export async function readManifest(tasks, file) {
  const {clips, provider, model, voiceId} = JSON.parse(await readFile(file,"utf8"));
  if (!Array.isArray(clips)) throw new Error("音频清单缺少 clips。");
  const lookup = new Map(clips.map(c=>[identity(c),c.path]));
  if (lookup.size !== clips.length) throw new Error("清单包含重复的音频片段。");
  const base = await realpath(dirname(file));
  const paths = [];
  for (const t of tasks) {
    const path = lookup.get(identity(t));
    if (typeof path!=="string" || isAbsolute(path) || !/\.(mp3|wav|flac|m4a)$/iu.test(path)) {
      throw new Error("缺少匹配的音频片段："+t.id+" / "+(t.beat+1));
    }
    const full = await realpath(resolve(base,path));
    if (!within(base,full)) throw new Error("音频文件需位于清单目录："+t.id);
    paths.push(full);
  }
  const named = v => typeof v==="string"?v.slice(0,120):undefined;
  return {paths, provider:named(provider), model:named(model), voiceId:named(voiceId)};
}

export async function synthesize(tasks, key, dir) {
  if (!key) throw new Error("请在本地环境配置 MINIMAX_API_KEY，再用 --minimax。");
  const weight = tasks.reduce((n,{text})=>n+[...text].length+(text.match(/\p{Script=Han}/gu)??[]).length,0);
  if (weight>3000) throw new Error("配音稿超过本地 3000 字符预算，请拆分或缩短。");
  await mkdir(join(dir,"voice"),{recursive:true});
  let last=0;
  const clips=[];
  for(const task of tasks) {
    const hash=createHash("sha256").update(JSON.stringify([model,voiceId,.99,task.text])).digest("hex").slice(0,24);
    const path="voice/"+hash+".mp3", full=join(dir,path);
    if (!((await stat(full).catch(()=>null))?.size>300)) {
      await sleep(Math.max(0,6800-(Date.now()-last)));
      last=Date.now();
      const response = await fetch("https://api.minimax.cn/v1/t2a_v2", {
        method:"POST",redirect:"error",signal:AbortSignal.timeout(60000),
        headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
        body:JSON.stringify({
          model,text:task.text,stream:false,output_format:"hex",
          voice_setting:{voice_id:voiceId,speed:.99,vol:1,pitch:0},
          audio_setting:{format:"mp3",sample_rate:32000,bitrate:128000,channel:1},
        }),
      });
      if (!response.ok) throw new Error("MiniMax HTTP 失败："+response.status);
      const {data,base_resp} = await response.json();
      const hex=data?.audio;
      if (base_resp?.status_code!==0 || typeof hex!=="string" || hex.length<600 || hex.length%2 || !/^[0-9a-f]+$/iu.test(hex)) {
        throw new Error("MiniMax 没有返回可用的配音，状态码："+(Number.isInteger(base_resp?.status_code)?base_resp.status_code:"未知"));
      }
      await writeFile(full,Buffer.from(hex,"hex"));
    }
    clips.push({...task,path});
  }
  const file=join(dir,"voice-manifest.json");
  await writeFile(file,JSON.stringify({provider:"MiniMax",model,voiceId,clips},null,2)+"\n","utf8");
  return readManifest(tasks,file);
}

export async function decode(path) {
  const pcm=await run("ffmpeg",["-hide_banner","-loglevel","error","-nostdin","-protocol_whitelist","file,pipe","-i",path,
    "-vn","-ac","1","-ar",String(sampleRate),"-f","s16le","pipe:1"],{binary:true});
  const step=sampleRate/100;
  const mask=[];
  for (let i=0;i+step<=pcm.length/2;i+=step) {
    let e=0;
    for(let j=i;j<i+step;j++){const v=pcm.readInt16LE(2*j);e+=v*v;}
    mask.push(Math.sqrt(e/step)>140);
  }
  const first=mask.findIndex((v,i)=>v&&mask[i+1]), last=mask.findLastIndex((v,i)=>v&&mask[i-1]);
  if(first<0||last<first+10) throw new Error("旁白没有足够的有效语音："+path);
  return pcm.subarray(2*Math.max(0,(first-5)*step),2*Math.min(pcm.length/2,(last+12)*step));
}
