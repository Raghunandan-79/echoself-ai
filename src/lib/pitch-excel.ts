import {strFromU8,strToU8,unzipSync,zipSync} from "fflate";
import {reviewSections,type Session,type Review} from "./pitch";

export type Progress={done:boolean;note:string};
const escapeXml=(s:string)=>s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,"")
  .replace(/_x([a-f0-9]{4})_/gi,"_x005F_x$1_").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");

// Fill only string cells. Student text must never become a spreadsheet formula.
export function pitchWorkbook(template:Uint8Array,session:Session,review:Review,progress:Progress[]){
  const files=unzipSync(template);
  const edit=(name:string,fn:(s:string)=>string)=>{
    const path="xl/"+name+".xml";
    files[path]=strToU8(fn(strFromU8(files[path])));
  };
  const fields:Record<string,string>={};
  reviewSections(review).forEach(([,text],i)=>fields["REVIEW"+i]=text);
  review.actions.forEach(({task,evidence},i)=>{
    fields["TASK"+i]=task;
    fields["EVIDENCE"+i]=evidence;
    fields["NOTE"+i]=progress[i]?.note||"";
  });
  edit("sharedStrings",s=>s.replace(/__(\w+\d)__/g,(_,key)=>escapeXml(fields[key])));
  const count=progress.filter(p=>p.done).length;
  edit("worksheets/sheet1",s=>s.replace(/(<c r="A([5-9])" [^>]*t="b"><v>)0/g,
    (_,prefix,row)=>prefix+(progress[Number(row)-5]?.done?"1":"0"))
    .replace("<v>0 of 5 completed", "<v>"+count+" of 5 completed")
    .replace("ROWS(A5:A9)</f><v>0","ROWS(A5:A9)</f><v>"+count/5));
  const entries=[["Pitch",session.pitch],...session.rounds.flatMap((r,i)=>[
    ["Question "+(i+1),r.question],["Answer "+(i+1),r.answer]
  ])];
  edit("worksheets/sheet3",s=>{
    const rows:string[]=[];
    for(const [label,text] of entries){
      const parts=text.replace(/\r\n?/g,"\n").match(/(?:[^\n]{1,80}\n?|\n)/gu)??[""];
      for(let pos=0;pos<parts.length;pos+=14){
        const n=rows.length+3;
        const value=parts.slice(pos,pos+14).join("");
        const cell=(address:string,style:number,content:string)=>
          '<c r="'+address+n+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+escapeXml(content)+'</t></is></c>';
        rows.push('<row r="'+n+'" ht="'+(22+20*Math.min(14,parts.length-pos))+'" customHeight="1">'+
          cell("A",2,label+(pos?" (cont.)":""))+cell("B",4,value)+'</row>');
      }
    }
    return s.replace('ref="A1:B3"','ref="A1:B'+(rows.length+2)+'"')
      .replace(/<row r="3".*?<\/row>/,()=>rows.join(""));
  });
  return zipSync(files);
}

export async function saveExcel(session:Session,review:Review,progress:Progress[]){
  const r=await fetch("/pitch-tracker.xlsx");
  if(!r.ok)throw Error("Missing workbook template");
  const bytes=pitchWorkbook(new Uint8Array(await r.arrayBuffer()),session,review,progress);
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  link.download="Pitch-progress-"+new Date().toISOString().slice(0,10)+".xlsx";
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
