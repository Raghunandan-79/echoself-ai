import { guide, type Review } from "./mentor";
import { stageAdvice, stages } from "./project-stages";
import type {Profile} from "./student-context";

export function projectReview(data:Review,profile:Profile){
  const {brief,question:q,stage}=data;
  const title=brief[0] || profile.project;
  const context=title ? "For “"+title.slice(0,85)+"”, " : "";
  const prefix=context ? context+"try this next.\n\n" : "";
  if(/viva|presentation|pitch|demo\b/i.test(q))
    return prefix+"Open with the user problem, demonstrate one complete task, then compare your result with a baseline. Prepare for three questions. Why this approach? Which case failed? What would you change with another week?";
  if(/tech stack|architecture|database|framework|methodology/i.test(q))
    return prefix+"Sketch the smallest working path from input to output. For a web prototype, start with a single application and a relational database for structured records. Separate model inference only if it needs a different runtime. Compare two options on latency, cost and your team’s experience.";
  if(/debug|error|bug\b|crash/i.test(q))
    return prefix+"Reproduce one failure with the smallest input. Write down the expected and actual output, then isolate the first step where they differ. Share the exact error and the relevant code without keys or personal data.";
  if(/test|metric|accuracy|validat/i.test(q) && !stage)
    return prefix+(brief[3]?"Measure “"+brief[3].slice(0,120)+"” on the same inputs before and after your change. ":"Choose one measurable outcome first. ")+
      (/classif|detect/i.test(brief.join(" ")+q)?"Use held-out examples. Record false positives and missed detections for each class.":"Test a usual case, a boundary case and a failure. Record expected output, actual output and evidence for each.");
  if(stage){
    const missing=stage.notes.findIndex(v=>!v.trim());
    return prefix+(missing<0 ? stageAdvice(stage).replace(/^AI review is unavailable. /,"") :
      stages[stage.index].tips[missing])+(stage.previous.some(Boolean)?" Compare this with your previous stage, especially “"+stage.previous.find(v=>v.trim())!.slice(0,100)+"”.":"");
  }
  return guide(brief,false,q)+(profile.progress?"\n\nUse your latest milestone as the starting point — "+profile.progress.slice(0,140):"");
}
