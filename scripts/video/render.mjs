import { constants } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { clipTasks, decode, readManifest, synthesize } from "./audio.mjs";
import { sha256 } from "./web-release.mjs";
import { buildCards, width, height } from "./cards.mjs";
import { requireEditorial } from "./editorial.mjs";
import { checkMedia } from "./media-qa.mjs";
import { run } from "./process.mjs";
import { buildProject } from "./project.mjs";
import { assemblePcm, fps, planTimeline, sampleRate, wrapCaption } from "./timeline.mjs";

function stamp(frame, precision) {
  const tic=10**precision, tick=Math.round(frame*tic/fps);
  const pad=(n,len=2)=>String(n).padStart(len,"0");
  return pad(Math.floor(tick/(3600*tic)))+":"+pad(Math.floor(tick/(60*tic))%60)+":"+
    pad(Math.floor(tick/tic)%60)+(precision===2?".":",")+pad(tick%tic,precision);
}

function captions(timing) {
  const header=[
    "[Script Info]","ScriptType: v4.00+","WrapStyle: 2","ScaledBorderAndShadow: yes","PlayResX: "+width,"PlayResY: "+height,"",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Read,Microsoft YaHei,51,&H00FFFFFF,&H0000FFFF,&H00383020,&H64000000,-1,0,0,0,100,100,0,0,1,1.2,0,5,86,170,0,1","",
    "[Events]","Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  let srt="";
  for (const [i,c] of timing.shots.flatMap(s=>s.cues).entries()) {
    const text=c.caption.replaceAll("{","｛").replaceAll("}","｝").replaceAll("\\","＼").replaceAll("\n","\\N");
    header.push("Dialogue: 0,"+stamp(c.start,2)+","+stamp(c.end,2)+",Read,,0,0,0,,{\\an5\\pos(495,1424)}"+text);
    srt+=(i+1)+"\n"+stamp(c.start,3)+" --> "+stamp(c.end,3)+"\n"+c.caption+"\n\n";
  }
  return {ass:header.join("\n")+"\n",srt};
}

async function encodeCards(timing, cards, dir) {
  await mkdir(join(dir,"cuts"),{recursive:true});
  const files=[];
  let next=0;
  await Promise.all(Array.from({length:2},async()=>{
    let i;
    while((i=next++)<timing.shots.length){
      const s=timing.shots[i];
      const file="cuts/"+String(i+1).padStart(2,"0")+".mp4";
      const args=["-hide_banner","-loglevel","error","-nostdin","-y"];
      if(s.fade){
        const time=(s.fade/fps).toFixed(6);
        args.push("-loop","1","-framerate",String(fps),"-t",time,"-i",cards[i-1],
          "-loop","1","-framerate",String(fps),"-i",cards[i],"-filter_complex_threads","2","-filter_complex",
          "[0:v]format=yuv444p,setsar=1,settb=1/"+fps+"[a];[1:v]format=yuv444p,setsar=1,settb=1/"+fps+
          "[b];[a][b]xfade=transition=fade:duration="+time+":offset=0,format=yuv420p[out]","-map","[out]");
      } else {
        args.push("-loop","1","-framerate",String(fps),"-i",cards[i],"-vf","format=yuv420p,setsar=1");
      }
      await run("ffmpeg",[...args,"-frames:v",String(s.frames),"-an","-r",String(fps),"-c:v","libx264",
        "-preset","veryfast","-crf","18","-threads","3","-pix_fmt","yuv420p",file],{cwd:dir});
      files[i]=file;
    }
  }));
  await writeFile(join(dir,"cuts.ffconcat"),["ffconcat version 1.0",...files.map(p=>"file '"+p+"'")].join("\n")+"\n","utf8");
}

async function main() {
  const key=process.env.MINIMAX_API_KEY?.trim();
  delete process.env.MINIMAX_API_KEY;
  const {values:args}=parseArgs({options:{
    edition:{type:"string"},script:{type:"string"},qa:{type:"string"},out:{type:"string"},
    "audio-manifest":{type:"string"},minimax:{type:"boolean"},help:{type:"boolean"},
  }});
  if(args.help){
    console.log("npm run render:video -- --edition <晨报JSON> --script <口播JSON> --qa <已通过编辑QA> (--audio-manifest <配音清单> | --minimax) --out <MP4>");
    return;
  }
  if(!args.edition||!args.script||!args.qa||!args.out||Boolean(args.minimax)===Boolean(args["audio-manifest"])) {
    throw new Error("请填写 --edition、--script、--qa 和 --out，并在 --audio-manifest、--minimax 中选一项。");
  }
  const out=resolve(args.out);
  if(extname(out).toLowerCase()!==".mp4" || await stat(out).catch(()=>null)) throw new Error("--out 须指定尚未存在的 MP4 文件。");
  const json=async file=>JSON.parse(await readFile(file,"utf8"));
  const [edition,script]=await Promise.all([json(args.edition),json(args.script)]);
  const project=buildProject(edition,script);
  for(const s of project.scenes) for(const [,caption] of s.beats) wrapCaption(caption);
  const editorial=requireEditorial(edition,script,project,await json(args.qa));
  const tasks=clipTasks(project.scenes);
  const root=resolve("work");
  await mkdir(root,{recursive:true});
  const dir=await mkdtemp(join(root,"video-"+project.date+"-"));
  const voice=args.minimax?await synthesize(tasks,key,dir):await readManifest(tasks,resolve(args["audio-manifest"]));
  const pcm=[];
  for(const p of voice.paths) pcm.push(await decode(p));
  const timing=planTimeline(project.scenes,pcm.map(b=>b.length/2));
  const files=captions(timing);
  await writeFile(join(dir,"narration.pcm"),assemblePcm(timing,pcm));
  await writeFile(join(dir,"captions.ass"),files.ass,"utf8");
  await writeFile(join(dir,"captions.srt"),files.srt,"utf8");
  await writeFile(join(dir,"narration.txt"),project.scenes.map(s=>s.beats.map(b=>b[0]).join("")).join("\n\n")+"\n","utf8");
  const seconds=timing.frames/fps;
  console.log("渲染 "+timing.shots.length+" 张完整画面，"+seconds.toFixed(2)+" 秒。");
  const cards=await buildCards(project,dir);
  await encodeCards(timing,cards,dir);
  const master="master.mp4";
  await run("ffmpeg",["-hide_banner","-loglevel","error","-nostdin","-y","-f","concat","-safe","1","-i","cuts.ffconcat",
    "-f","s16le","-ar",String(sampleRate),"-ac","1","-i","narration.pcm","-map","0:v:0","-map","1:a:0",
    "-vf","fps="+fps+",setsar=1,ass=captions.ass","-af","highpass=f=72,loudnorm=I=-16:TP=-1.8:LRA=6",
    "-c:v","libx264","-preset","veryfast","-crf","18","-tune","animation","-threads","4","-pix_fmt","yuv420p",
    "-c:a","aac","-b:a","144k","-ar",String(sampleRate),"-ac","1","-movflags","+faststart","-t",seconds.toFixed(6),
    "-metadata","title="+project.title,"-metadata","comment="+(voice.provider==="MiniMax"?"Synthetic narration by MiniMax Speech.":"Narration sourced from the supplied production audio."),
    master],{cwd:dir});
  const media=await checkMedia(project,timing,dir,master);
  const qaReport=join(dir,"qa-report.json");
  const outputSha256=media.status==="pass"?sha256(await readFile(join(dir,master))):undefined;
  await writeFile(qaReport,JSON.stringify({edition:project.date,status:media.status,editorial,media,outputSha256},null,2)+"\n","utf8");
  if(media.status!=="pass") throw new Error("成片 QA 未通过，未导出："+media.failures.join("；")+"。报告："+qaReport);
  const report={edition:project.date,title:project.title,seconds, ...timing,
    narrator:{provider:voice.provider,model:voice.model,voiceId:voice.voiceId},
    scenes:project.scenes.map(({id,kind,indices,quotes,sources,afterClose,otherQuoteCount})=>({id,kind,indices,quotes,sources,afterClose,otherQuoteCount})),
    probe:media.probe,qa:{status:"pass",report:"qa-report.json",inputs:editorial.inputs}};
  const manifest=join(dir,"render-manifest.json");
  await writeFile(manifest,JSON.stringify(report,null,2)+"\n","utf8");
  await copyFile(join(dir,master),out,constants.COPYFILE_EXCL);
  console.log(JSON.stringify({out,manifest,qaReport,seconds,shots:timing.shots.length,
    shortestStableSeconds:Math.min(...timing.shots.map(s=>s.stableFrames))/fps}));
}

main().catch(error=>{console.error(error.message);process.exitCode=1;});
