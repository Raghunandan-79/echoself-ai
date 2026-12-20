import {spawn} from "node:child_process";
import {join} from "node:path";
export function readScreenshot(image:string){
  if(process.platform!=="win32" || process.env.MENTOR_OCR!=="1")return Promise.resolve("");
  return new Promise<string>(resolve=>{
    const child=spawn(join(process.cwd(),"data","bin","MentorOcr.exe"),[],
      {windowsHide:true,stdio:["pipe","pipe","ignore"],timeout:5500});
    let out="";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data",chunk=>{out+=chunk;});
    child.on("error",()=>resolve(""));
    child.stdin.on("error",()=>resolve(""));
    child.on("close",code=>resolve(code===0?out.trim().slice(0,1100):""));
    child.stdin.end(image.split(",")[1]);
  });
}
