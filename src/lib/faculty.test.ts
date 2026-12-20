import {test,expect} from "bun:test";
import {profileFor,scopedStudent} from "./student-context";
import {fileFormat,readProject} from "./project-file";
import {newBook} from "./project-stages";
import {projectReview} from "./project-review";
import {POST} from "../app/api/mentor/route";

const profile={programme:"CSE",academics:"Private marks",goals:"Internship",project:"Booking",progress:"Trial",id:"never"};
test("context is minimal for each role",()=>{
  expect(profileFor(profile,"project")).toEqual({programme:"CSE",goals:"Internship",project:"Booking",progress:"Trial"});
  expect(profileFor(profile,"academic")).toEqual({programme:"CSE",goals:"Internship",academics:"Private marks"});
  expect(profileFor(profile,"wellbeing")).toEqual({});
});
test("only fresh self-scoped records can be previewed",()=>{
  const row={scope:"self",updatedAt:new Date().toISOString(),student:profile};
  expect(scopedStudent(row,"project")?.profile.project).toBe("Booking");
  expect(scopedStudent({...row,scope:"admin"},"project")).toBeNull();
  expect(scopedStudent({...row,updatedAt:"2020-06-01"},"project")).toBeNull();
  expect(scopedStudent(row,"wellbeing")).toBeNull();
});
const brief=["Room booking","Double booking","Web app","Conflicts"];
test("restore preserves revisions and removes untrusted source metadata",()=>{
  const backup={format:fileFormat,brief,book:newBook(),messages:[{role:"assistant",content:"Test",mode:"source",source:"invented"}]};
  const project=readProject(JSON.stringify(backup));
  expect(project.messages[0].mode).toBe("imported");
  expect(project.messages[0]).not.toHaveProperty("source");
  expect(project.book).toHaveLength(8);
  expect(()=>readProject(JSON.stringify({...backup,messages:[{role:"system",content:"Test"}]}))).toThrow();
});
test("review tasks use the project title and a specific next step",()=>{
  expect(projectReview({brief,history:[],question:"How to debug?"},{})).toContain("Reproduce");
  expect(projectReview({brief,history:[],question:"How to test?"},{})).toContain("Conflicts");
});
test("other guides cannot receive images and expected files are JPEG only",async()=>{
  for(const [role,image] of [["study","data:image/jpeg;base64,/9j/AAA"],["project","data:text/html;base64,abcd"]]){
    const res=await POST(new Request("http://localhost/api/mentor",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({role,image,question:"Review",brief:["","","",""],history:[]})}));
    expect(res.status).toBe(400);
  }
});
