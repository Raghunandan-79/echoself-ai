import {test,expect} from "bun:test";
import {retrieve,reviewDocument,validEvidence} from "./material";
import {lookup} from "./guide-sources";
const record={title:"Pilot",owner:"Faculty",revision:"2",reviewer:"Tutor",role:"project",effective:"2026-01-01",expires:"2027-03-01",approved:true,questions:["Which documents are required for project approval?"],excerpt:"Reviewed text",section:"1"};
test("paraphrase retrieval respects role, scope and ambiguous answers",()=>{
  const question="What paperwork do I need for project clearance?";
  expect(lookup([record],"project",question,"2026-06-01")?.reply).toBe("Reviewed text");
  expect(lookup([record],"career",question,"2026-06-01")).toBeNull();
  expect(lookup([record,record],"project",question,"2026-06-01")).toBeNull();
  expect(lookup([record],"project","Can you approve my project?","2026-06-01")).toBeNull();
});
test("document retrieval gives page evidence and distinguishes missing sections",()=>{
  const pages=["An introduction to scheduling.","The evaluation baseline measures accuracy over 50 bookings."];
  const doc={name:"pilot.pdf",unit:"page",pages,review:reviewDocument(pages)};
  const evidence=retrieve(doc,"Which performance metric was used for validation?");
  expect(evidence.passages[0].page).toBe(2);
  expect(evidence.missing).toContain("Limitations");
  expect(validEvidence(evidence)).toBe(true);
  expect(validEvidence({...evidence,passages:[{page:2,text:"x".repeat(571)}]})).toBe(false);
  expect(retrieve(doc,"What is the population of Brazil?").passages).toHaveLength(0);
});
