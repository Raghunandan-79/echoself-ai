import { spawn } from "node:child_process";
import {existsSync} from "node:fs";
import path from "node:path";
import {reviewDocument} from "@/lib/material";

function parse(bytes:Buffer,kind:string){
  const poppler=process.env.PATH?.split(path.delimiter).find(s=>/poppler[\\/]Library[\\/]bin$/i.test(s));
  const bundled=poppler && path.resolve(poppler,"../../../../python/python.exe");
  const python=process.env.DOCUMENT_PYTHON || (bundled && existsSync(/*turbopackIgnore: true*/ bundled)?bundled:"python");
  return new Promise<string[]>((resolve,reject)=>{
    const child=spawn(python,["-B",path.join(process.cwd(),"python","mentor_document.py"),kind],{windowsHide:true,timeout:15000,stdio:["pipe","pipe","ignore"]});
    let output="";
    child.stdout.on("data",chunk=>{output+=chunk;if(output.length>3500000)child.kill();});
    child.once("error",reject);
    child.stdin.on("error",reject);
    child.once("close",code=>{
      if(code!==0)return reject(Error());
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
  }catch{return fail("Could not read this file. Use unencrypted text, up to 80 PDF pages and 250,000 characters.");}
}
