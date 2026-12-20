import {validBook,type Entry,stages} from "./project-stages";
import {validReview,type Turn} from "./mentor";
export const fileFormat = "echoself-project-1";
export function readProject(text:string) {
  const value=JSON.parse(text);
  if(value?.format!==fileFormat || !validBook(value.book) ||
    !validReview({brief:value.brief,question:"restore",history:[]}) ||
    !Array.isArray(value.messages) || value.messages.length>20 ||
    !value.messages.every((m:Turn & {section?:number})=>validReview({brief:value.brief,question:"restore",history:[m]}) &&
      (m.section===undefined || (Number.isInteger(m.section) && m.section>=-1 && m.section<stages.length)))) throw Error("Invalid project file");
  const book:Entry[]=value.book.map((e:Entry)=>({notes:e.notes,versions:e.versions.map(({notes,saved})=>({notes,saved}))}));
  // Imported text can never be promoted to an institutional source.
  const messages=value.messages.map((m:Turn & {section?:number})=>({content:m.content,role:m.role,section:m.section??-1,mode:"imported" as const}));
  return {book,brief:value.brief as string[],messages:messages as (Turn & {section:number;mode:"imported"})[],
    index:Number.isInteger(value.index) && stages[value.index] ? value.index : -1};
}
