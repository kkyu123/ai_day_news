import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, mkdtemp, rmdir, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { checkMedia } from "./media-qa.mjs";
import { run } from "./process.mjs";
import { fps, planTimeline, sampleRate } from "./timeline.mjs";

test("用实际 FFmpeg 完整解码验收，白底短片通过、黑底短片被拦截",async()=>{
  const root=resolve("work");
  await mkdir(root,{recursive:true});
  const dir=await mkdtemp(join(root,"media-qa-test-"));
  const files=["white.mp4","black.mp4"];
  const project={scenes:[{id:"open",kind:"open",beats:[["测试口播","测试口播"]]}]};
  const timing=planTimeline(project.scenes,[sampleRate]);
  try{
    for(const [i,color] of ["white","black"].entries()){
      await run("ffmpeg",["-hide_banner","-loglevel","error","-nostdin",
        "-f","lavfi","-i","color=c="+color+":s=1080x1920:r="+fps,
        "-f","lavfi","-i","sine=frequency=440:sample_rate="+sampleRate,
        "-t",String(timing.frames/fps),"-c:v","libx264","-preset","ultrafast","-threads","2",
        "-pix_fmt","yuv420p","-c:a","aac",files[i]],{cwd:dir});
    }
    const pass=await checkMedia(project,timing,dir,files[0]);
    assert.equal(pass.status,"pass",pass.failures.join("；"));
    const fail=await checkMedia(project,timing,dir,files[1]);
    assert.equal(fail.status,"fail");
    assert.deepEqual(fail.failures,["成片检测到黑场"]);
  } finally {
    for(const f of files) await unlink(join(dir,f)).catch(e=>{if(e.code!=="ENOENT")throw e;});
    await rmdir(dir);
  }
});
