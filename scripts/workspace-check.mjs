import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {join} from "node:path";
const root="http://127.0.0.1:3001/api/";
const sql=new DatabaseSync(join("tmp","qa-workspace","guidance.sqlite"),{readOnly:false});
const tag=randomBytes(5).toString("hex");
const accounts=[];
async function user(role){
  let cookie="",actor;
  async function run(action,data={},expected=200,endpoint="workspace"){
    const r=await fetch(root+endpoint,{method:action?"POST":"GET",headers:{cookie,"Content-Type":"application/json"},body:action?JSON.stringify({action,actor,...data}):undefined});
    const out=await r.json();
    assert.equal(r.status,expected,action+" "+(out.error||""));
    if (r.headers.get("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];
    return out;
  }
  const creds={name:"pilot"+tag+accounts.length,password:randomBytes(16).toString("hex")};
  const account=(await run("register",{...creds,role})).user;
  assert.equal(account.role,"student");
  actor=account.id;
  accounts.push(actor);
  await run("logout");
  if(role==="admin")sql.prepare("UPDATE members SET role='admin' WHERE id=?").run(actor);
  await run("login",creds);
  return {run,id:actor,login:()=>run("login",creds)};
}
const admin=await user("admin"),student=await user("student"),other=await user("student"),faculty=await user("student"),outsider=await user("student");
for(const f of [faculty,outsider]){
  await admin.run("role",{id:f.id,role:"faculty"});
  assert.equal((await f.run()).user,null);
  await f.login();
}
const brief=["Project "+tag,"Wait times","Booking","Minutes"],book=Array.from({length:8},()=>({notes:["","",""],versions:[]}));
await student.run("save",{guide:"project",record:{brief,book,index:-1,messages:[{role:"user",content:"PRIVATE_CHAT"}],profile:{progress:"PRIVATE_NOTE"}}});
await student.run("logout");await student.login();
const own=await student.run(null,{},200,"workspace?guide=project");
assert.equal(own.record.messages[0].content,"PRIVATE_CHAT");
assert.equal((await other.run(null,{},200,"workspace?guide=project")).record,null);
await student.run("submit",{faculty:faculty.id,brief,book});
await student.run("submit",{faculty:faculty.id,brief,book},400);
const assigned=await faculty.run();
assert(!JSON.stringify(assigned).includes("PRIVATE"));
assert.equal((await outsider.run()).submissions.length,0);
assert.equal((await other.run()).submissions.length,0);
const decision={id:assigned.submissions[0].id,feedback:"Add a baseline.",status:"Changes requested"};
await outsider.run("decide",decision,400);
await student.run("decide",decision,403);
await faculty.run("decide",decision);
await faculty.run("decide",decision,400);
assert.equal((await student.run()).submissions[0].feedback,decision.feedback);
await student.run("forget",{guide:"project"});
assert.equal((await student.run(null,{},200,"workspace?guide=project")).record,null);
const query="Which documents are required for project approval "+tag+"?";
const publication=await admin.run("publish",{role:"project",title:"Test only",owner:"Example",section:"1",revision:"1",question:query,excerpt:"Test only "+tag,effective:"2026-01-01",expires:"2030-01-01"});
const ask=()=>student.run("question",{question:query,brief,history:[],role:"project"},200,"mentor");
assert.equal((await ask()).mode,"source");
await admin.run("revoke",{id:publication.sources[0].id});
assert.equal((await ask()).mode,"guide");
for (const id of accounts){
 for(const [table,key] of [["sessions","member"],["submissions","student"],["notes","member"],["sources","author"],["members","id"]])sql.prepare("DELETE FROM "+table+" WHERE "+key+"=?").run(id);
}
sql.close();
console.log("Passed account, assignment, private memory, duplicate decision and publication checks.");
