import {test,expect} from "bun:test";
import {readFileSync} from "node:fs";
import {unzipSync,strFromU8} from "fflate";
import {pitchWorkbook} from "./pitch-excel";

test("Excel contains checked tasks, dynamic totals, feedback and a safe transcript",()=>{
  const actions=Array.from({length:5},(_,i)=>({task:"Task "+i,evidence:"Check "+i}));
  const session={pitch:"=1+2",rounds:[{question:"Cost?",answer:"A & B <3"}]};
  const bytes=pitchWorkbook(readFileSync("public/pitch-tracker.xlsx"),session,
    {keep:"Good",improve:"Detail",next:"Try",actions},actions.map((_,i)=>({done:i<2,note:"=SUM(1,2)"})));
  const files=unzipSync(bytes);
  const xml=(name:string)=>strFromU8(files["xl/"+name+".xml"]);
  const tracker=xml("worksheets/sheet1");
  expect(xml("featurePropertyBag/featurePropertyBag")).toContain("Checkbox");
  expect(xml("styles")).toContain("xfComplement");
  expect(tracker.match(/t="b"><v>1/g)).toHaveLength(2);
  expect(tracker.match(/t="b"><v>0/g)).toHaveLength(3);
  expect(tracker).toContain("COUNTIF(A5:A9,TRUE)");
  expect(tracker).toContain("2 of 5 completed");
  expect(tracker).toContain("<v>0.4</v>");
  expect(tracker).toContain('sqref="E5:E9"');
  expect(xml("sharedStrings")).toContain("=SUM(1,2)");
  expect(xml("sharedStrings")).not.toContain("__TASK");
  expect(xml("worksheets/sheet3")).toContain("A &amp; B &lt;3");
  expect(xml("worksheets/sheet3")).not.toContain("<f>");
});
