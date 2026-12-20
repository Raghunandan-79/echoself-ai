const fs=require("node:fs"),path=require("node:path"),{execFileSync}=require("node:child_process");
if(process.platform!=="win32")process.exit(0);
const base=process.env.SystemRoot;
const gac=path.join(base,"Microsoft.NET","assembly","GAC_MSIL","System.Runtime.WindowsRuntime");
const runtime=path.join(gac,fs.readdirSync(gac)[0],"System.Runtime.WindowsRuntime.dll");
const refs=["Foundation","Graphics","Media","Storage","Globalization"].map(n=>"/reference:"+path.join(base,"System32","WinMetadata","Windows."+n+".winmd"));
fs.mkdirSync("data/bin",{recursive:true});
execFileSync(path.join(base,"Microsoft.NET","Framework64","v4.0.30319","csc.exe"),["/nologo","/target:exe","/out:"+path.resolve("data/bin/MentorOcr.exe"),"/reference:"+runtime,...refs,...["System.Runtime","System.Runtime.InteropServices.WindowsRuntime"].map(n=>{const d=path.join(gac,"..",n);return "/reference:"+path.join(d,fs.readdirSync(d)[0],n+".dll")}),path.resolve("scripts/MentorOcr.cs")],{stdio:"inherit",windowsHide:true});


