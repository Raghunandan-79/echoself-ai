import { DatabaseSync } from "node:sqlite";
import { randomBytes,createHash,scrypt,timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { join } from "node:path";
import { mkdirSync } from "node:fs";

const derive=promisify(scrypt);
export const digest=(value:string)=>createHash("sha256").update(value).digest("hex");
export const token=()=>randomBytes(32).toString("hex");
export type Member={id:number;name:string;role:"student"|"faculty"|"admin"};
let connection:DatabaseSync|undefined;
export function db(){
  if(connection)return connection;
  const dir=process.env.ECHO_WORKSPACE_DIR || join(process.cwd(),"data","workspace");
  mkdirSync(dir,{recursive:true});
  const conn=new DatabaseSync(join(dir,"guidance.sqlite"));
  conn.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS members(id INTEGER PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,role TEXT,salt TEXT,secret TEXT);
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,member INTEGER,expires INTEGER);
    CREATE TABLE IF NOT EXISTS attempts(name TEXT PRIMARY KEY,n INTEGER,until INTEGER);
    CREATE TABLE IF NOT EXISTS notes(member INTEGER,guide TEXT,body TEXT,updated INTEGER,PRIMARY KEY(member,guide));
    CREATE TABLE IF NOT EXISTS submissions(id INTEGER PRIMARY KEY,student INTEGER,faculty INTEGER,body TEXT,status TEXT,feedback TEXT,created INTEGER,reviewed INTEGER);
    CREATE TABLE IF NOT EXISTS sources(id INTEGER PRIMARY KEY,body TEXT,active INTEGER,author INTEGER,created INTEGER);
  `);
  connection=conn;return conn;
}
export function current(session:string){
  if(!session)return null;
  return db().prepare("SELECT m.id,m.name,m.role FROM members m JOIN sessions s ON m.id=s.member WHERE s.hash=? AND s.expires>?").get(digest(session),Date.now()) as Member|undefined;
}
export class InputError extends Error {}
export function requireValue(v:unknown,message:string):asserts v { if(!v)throw new InputError(message); }
export async function authenticate(name:string,password:string,register:boolean){
  requireValue(typeof name==="string" && /^[a-z0-9_.-]{3,48}$/i.test(name),"Use 3–48 letters, digits, dots, underscores or hyphens.");
  requireValue(typeof password==="string" && password.length>=12 && password.length<=128,"Use a password of 12–128 characters.");
  const sql=db(),now=Date.now();
  const login=name.toLowerCase();
  sql.prepare("DELETE FROM attempts WHERE until<=?").run(now);
  sql.prepare("DELETE FROM sessions WHERE expires<=?").run(now);
  const attempt=sql.prepare("INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(name) DO UPDATE SET n=n+1 RETURNING n").get(login,now+300000);
  requireValue(Number(attempt?.n)<=8,"Please wait five minutes before trying again.");
  const account=sql.prepare("SELECT id,salt,secret FROM members WHERE name=?").get(login);
  const salt=String(account?.salt||token());
  const secret=await derive(password,salt,64) as Buffer;
  let id=Number(account?.id);
  if(register){
    const result=sql.prepare("INSERT OR IGNORE INTO members(name,role,salt,secret) VALUES(?,'student',?,?)").run(name,salt,secret.toString("hex"));
    requireValue(result.changes===1,"Choose another username.");
    id=Number(result.lastInsertRowid);
  }else requireValue(account && timingSafeEqual(secret,Buffer.from(String(account.secret),"hex")),"Check your username and password.");
  sql.prepare("DELETE FROM attempts WHERE name=?").run(login);
  const session=token();
  sql.prepare("INSERT INTO sessions VALUES(?,?,?)").run(digest(session),id,now+28800000);
  return session;
}
export function published(){
  return db().prepare("SELECT body FROM sources WHERE active=1").all().map(row=>JSON.parse(String(row.body)));
}
