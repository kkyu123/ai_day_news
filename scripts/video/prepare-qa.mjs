import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { prepareEditorial } from "./editorial.mjs";
import { buildProject } from "./project.mjs";
import { wrapCaption } from "./timeline.mjs";

try {
  const {values}=parseArgs({options:{
    edition:{type:"string"},script:{type:"string"},out:{type:"string"},help:{type:"boolean"},
  }});
  if(values.help) {
    console.log("npm run qa:video -- --edition <晨报JSON> --script <口播JSON> --out <编辑QA JSON>");
  } else {
    if(!values.edition||!values.script||!values.out) throw new Error("请填写 --edition、--script、--out。");
    const json=async file=>JSON.parse(await readFile(file,"utf8"));
    const [edition,script]=await Promise.all([json(values.edition),json(values.script)]);
    const project=buildProject(edition,script);
    for(const s of project.scenes) for(const [,caption] of s.beats) wrapCaption(caption);
    const file=resolve(values.out);
    await mkdir(dirname(file),{recursive:true});
    const review=prepareEditorial(edition,script,project);
    await writeFile(file,JSON.stringify(review,null,2)+"\n",{encoding:"utf8",flag:"wx"});
    console.log(JSON.stringify({file,status:review.status,sections:review.sections.length,inputs:review.inputs}));
  }
} catch(error) {
  console.error(error.message);
  process.exitCode=1;
}
