import { spawn } from "node:child_process";
import {existsSync} from "node:fs";
import path from "node:path";
import {reviewDocument} from "@/lib/material";

function resolveDocPython() {
  if (process.env.DOCUMENT_PYTHON) return process.env.DOCUMENT_PYTHON;
  if (process.env.LOCAL_PYTHON_PATH && existsSync(/*turbopackIgnore: true*/ process.env.LOCAL_PYTHON_PATH)) {
    return process.env.LOCAL_PYTHON_PATH;
  }
  const localApp = process.env.LOCALAPPDATA;
  if (localApp) {
    const py312 = path.join(/*turbopackIgnore: true*/ localApp, "Programs", "Python", "Python312", "python.exe");
    if (existsSync(/*turbopackIgnore: true*/ py312)) return py312;
  }
  const poppler = process.env.PATH?.split(path.delimiter).find(s => /poppler[\\/]Library[\\/]bin$/i.test(s));
  const bundled = poppler && path.resolve(/*turbopackIgnore: true*/ poppler, "../../../../python/python.exe");
  return bundled && existsSync(/*turbopackIgnore: true*/ bundled) ? bundled : "python";
}

function parse(bytes:Buffer,kind:string){
  const python=resolveDocPython();
  const script=path.join(/*turbopackIgnore: true*/ process.cwd(),"python","mentor_document.py");
  return new Promise<string[]>((resolve,reject)=>{
    const child=spawn(/*turbopackIgnore: true*/ python,["-B",script,kind],{windowsHide:true,timeout:15000,stdio:["pipe","pipe","pipe"]});
    let output="";
    let err="";
    child.stdout.on("data",chunk=>{output+=chunk;if(output.length>3500000)child.kill();});
    child.stderr.on("data",chunk=>{if(err.length<400)err+=chunk;});
    child.once("error",reject);
    child.stdin.on("error",reject);
    child.once("close",code=>{
      if(code!==0)return reject(new Error(err.trim()));
      try{resolve(JSON.parse(output));}catch{reject(Error());}
    });
    child.stdin.end(bytes);
  });
}
export async function POST(req:Request){
  const fail=(error:string)=>Response.json({error},{status:400});
  const kind=new URL(req.url).searchParams.get("kind")||"";
  if(!["pdf","docx","txt","md"].includes(kind) || req.headers.get("content-type")!=="application/octet-stream" ||
    Number(req.headers.get("content-length"))>8000000)return fail("Use a PDF, DOCX, TXT or Markdown file under 8 MB.");
  try{
    const data=Buffer.from(await req.arrayBuffer());
    if(!data.length||data.length>8000000)return fail("The file is empty or too large.");
    const pages=await parse(data,kind);
    if(!pages.some(p=>p.trim()))return fail("No readable text. Use a searchable PDF or text export.");
    return Response.json({pages,review:reviewDocument(pages)},{headers:{"Cache-Control":"no-store"}});
  }catch(e){
    const msg = e instanceof Error && e.message ? e.message : "Could not read this file. Use unencrypted text, up to 100 PDF pages and 250,000 characters.";
    return fail(msg);
  }
}
