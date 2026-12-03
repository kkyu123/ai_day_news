import { height, width } from "./cards.mjs";
import { dissolveFrames, fps, minimumStableFrames, sampleRate, samplesPerFrame } from "./timeline.mjs";
import { run } from "./process.mjs";

export function timelineFindings(project,timing) {
  const failures=[];
  if(timing.fps!==fps || timing.sampleRate!==sampleRate) failures.push("时间轴帧率或采样率错误");
  if(timing.shots.length!==project.scenes.length) failures.push("镜头数量与已审分段不一致");
  let end=0, said=0, marketStarted=false;
  for(const [i,shot] of timing.shots.entries()){
    const scene=project.scenes[i];
    if(shot.kind==="market") marketStarted=true;
    else if(marketStarted) failures.push("市场回顾之后出现非大盘分段："+shot.id);
    if(!scene || scene.id!==shot.id || scene.kind!==shot.kind){
      failures.push("分段顺序与已审脚本不一致："+shot.id);
      continue;
    }
    const fade=i===0?0:dissolveFrames;
    if(!Number.isInteger(shot.frames) || shot.start!==end || shot.end!==shot.start+shot.frames ||
       shot.fade!==fade || shot.stableFrames!==shot.frames-fade || shot.stableFrames<minimumStableFrames(scene)) {
      failures.push("分段时长、淡入或最短阅读时间不合格："+shot.id);
    }
    if (shot.cues.length!==scene.beats.length || shot.cues.at(-1)?.end!==shot.end) failures.push("字幕覆盖不完整："+shot.id);
    let cursor=shot.start+fade;
    for (const cue of shot.cues) {
      if (!Number.isInteger(cue.start) || !Number.isInteger(cue.end) || !Number.isInteger(cue.samples) ||
          cue.start<cursor || cue.end>shot.end || cue.samples<=0 || !cue.caption?.trim() ||
          cue.start+Math.ceil(cue.samples/samplesPerFrame)>cue.end || cue.clip!==said) {
        failures.push("口播或字幕与淡入重叠、缺失或溢出："+shot.id);
      }
      said++;
      cursor=cue.end;
    }
    end=shot.end;
  }
  if(end!==timing.frames||end<=0) failures.push("时间轴总帧数不符");
  return failures;
}

export function measureDiagnostics(log) {
  const volume=type=>{
    const raw=log.match(new RegExp(type+"_volume:\\s*(-?inf|[+-]?\\d+(?:\\.\\d+)?)\\s*dB","iu"))?.[1];
    const v=Number(raw);
    return Number.isFinite(v)?v:null;
  };
  const black=[...log.matchAll(/black_start:\s*([-\d.e+]+)\s+black_end:\s*([-\d.e+]+)/giu)]
    .map(m=>({start:Number(m[1]),end:Number(m[2])}));
  const pauses=[];
  let start=null;
  for (const match of log.matchAll(/silence_(start|end):\s*([-\d.e+]+)/giu)) {
    if(match[1]==="start") start=Number(match[2]);
    else if(Number.isFinite(start)){
      pauses.push({start,end:Number(match[2])});
      start=null;
    }
  }
  return {black,pauses,meanDb:volume("mean"),peakDb:volume("max")};
}

export function inspectMedia(probe,log,timing) {
  const failures=[];
  const videos=probe.streams?.filter(s=>s.codec_type==="video")??[];
  const audios=probe.streams?.filter(s=>s.codec_type==="audio")??[];
  const [v]=videos,[a]=audios;
  const duration=Number(probe.format?.duration);
  if(videos.length!==1 || v?.width!==width || v.height!==height || v.codec_name!=="h264" || v.pix_fmt!=="yuv420p" ||
     v.avg_frame_rate!==fps+"/1" || Number(v.nb_frames)!==timing.frames ||
     !Number.isFinite(duration) || Math.abs(duration-timing.frames/fps)>.08) {
    failures.push("成片画幅、编码、帧数或时长与时间轴不一致");
  }
  if(audios.length!==1 || a?.codec_name!=="aac" || a.channels!==1 || Number(a.sample_rate)!==sampleRate) {
    failures.push("成片缺少所需的 AAC 口播轨或采样规格错误");
  }
  const stats=measureDiagnostics(log);
  if(stats.black.length || /black_start:/u.test(log)) failures.push("成片检测到黑场");
  if(stats.peakDb===null || stats.meanDb===null || stats.meanDb < -30 || stats.peakDb > -.3) {
    failures.push("口播静音、过轻或峰值过高");
  }
  for(const shot of timing.shots) {
    for(const [i,cue] of shot.cues.entries()) {
      const from=cue.start/fps;
      const length=cue.samples/sampleRate;
      const to=from+length;
      const muted=stats.pauses.reduce((sum,s)=>sum+Math.max(0,Math.min(to,s.end)-Math.max(from,s.start)),0);
      if(muted>=length*.85) failures.push("该句口播大部分为静音："+shot.id+" / "+(i+1));
    }
  }
  return {failures,stats};
}

export async function checkMedia(project,timing,cwd,file) {
  const problems=timelineFindings(project,timing);
  let probe=null, stats=null;
  try {
    probe=JSON.parse(await run("ffprobe",["-v","error","-show_entries",
      "format=duration,size:stream=codec_type,codec_name,width,height,pix_fmt,avg_frame_rate,nb_frames,channels,sample_rate",
      "-of","json",file],{cwd}));
    const {stderr}=await run("ffmpeg",["-hide_banner","-nostdin","-nostats","-xerror","-v","info","-i",file,
      "-map","0:v:0","-map","0:a:0","-vf","blackdetect=d=0.03:pix_th=0.08:pic_th=0.985",
      "-af","silencedetect=n=-48dB:d=0.4,volumedetect","-f","null","-"],{cwd,diagnostics:true});
    const result=inspectMedia(probe,stderr,timing);
    stats=result.stats;
    problems.push(...result.failures);
  } catch(error) {
    problems.push("成片无法完整解码或读取："+error.message);
  }
  return {status:problems.length?"fail":"pass",failures:problems,probe,stats};
}
