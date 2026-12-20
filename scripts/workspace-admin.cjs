// Run on the host after registering the intended administrator in /workspace.
const {DatabaseSync}=require("node:sqlite");
const path=require("node:path");
const name=process.argv[2];
if(!name)throw Error("Supply the username of an existing account.");
const db=new DatabaseSync(path.join(process.env.ECHO_WORKSPACE_DIR||"data/workspace","guidance.sqlite"),{open:false});
db.open();
const result=db.prepare("UPDATE members SET role='admin' WHERE name=?").run(name);
if(!result.changes)throw Error("Register this account first.");
db.prepare("DELETE FROM sessions WHERE member IN (SELECT id FROM members WHERE name=?)").run(name);
console.log("Administrator assigned. Sign in again.");
db.close();
