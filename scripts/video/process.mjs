import { spawn } from "node:child_process";

export function run(command, args, {cwd, binary=false, diagnostics=false}={}) {
  return new Promise((resolve,reject) => {
    const child = spawn(command,args,{cwd,windowsHide:true,stdio:["ignore","pipe","pipe"]});
    const out=[],err=[];
    child.stdout.on("data",value=>out.push(value));
    child.stderr.on("data",value=>err.push(value));
    child.once("error",reject);
    child.once("close",(code)=>{
      if(code!==0) {
        reject(new Error(command+" 退出 ("+code+")："+Buffer.concat(err).toString("utf8").slice(-2200)));
      } else {
        const data=Buffer.concat(out);
        const stdout=binary ? data : data.toString("utf8");
        resolve(diagnostics ? {stdout,stderr:Buffer.concat(err).toString("utf8")} : stdout);
      }
    });
  });
}
