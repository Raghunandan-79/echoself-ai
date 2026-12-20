import type { YoloDetectedObject } from "./local-engine";

const cameraCue = /\b(camera|webcam|holding|held|in my hand|in front of you|behind me|wearing|look at (?:me|this|that|my)|what (?:can|do) you see|what(?:'s| is) (?:this|that)|on (?:my|the) screen|identify this|read (?:this|that)|(?:this|that) (?:object|image|photo|picture|item))\b|(?:मेरे हाथ|मेरे पास क्या|यह क्या है|ये क्या है|क्या दिख रहा)/i;

export function needsCallCamera(text: string, previousQuestion = "") {
  const studyMaterial = /\b(?:this|that)\s+(?:(?:class|exam|weekly)\s+)?(?:timetable|schedule|assignment)\b/i;
  return cameraCue.test(text) || studyMaterial.test(text) ||
    ((cameraCue.test(previousQuestion) || studyMaterial.test(previousQuestion)) &&
    /^(?:and\s+)?(?:what about (?:this|that|now)|how about (?:this|that|now)|can you see it now|what colou?r is it|what brand is it|and this|this one|now)\b/i.test(text.trim()));
}

export function asksForObjectLabel(text: string) {
  const asksForObject = /\b(holding|hold|in my hand|object|showing|what is this|what's this|what is that|what's that|what (?:can|do) you see|identify|name this)\b/i;
  const asksForDetails = /\b(read|solve|answer|math|calculate|equation|text|written|word|brand|logo|model|company|color|colour|explain|why|how|mean|meaning|count|many|say|where|which|like|plan|timetable|schedule|deadline|assignment)\b/i;
  return asksForObject.test(text) && !asksForDetails.test(text);
}

export function asksOnlyForHeldObject(text: string) {
  return asksForObjectLabel(text) &&
    /\b(holding|hold|in my hand)\b/i.test(text) &&
    !/\b(and|also|wearing|clothes|clothing|jacket|outfit|background|behind|sign|room|surroundings)\b/i.test(text);
}

export function firstVisualSentence(reply: string) {
  const sentences = new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(reply);
  return sentences[Symbol.iterator]().next().value?.segment.trim() ?? "";
}

// A box can identify what is visible but cannot establish what the user holds.
export function localObjectReply(objects: YoloDetectedObject[], question: string) {
  const candidates = objects.filter(object => !object.isPerson && !object.isBackgroundFurniture);
  const top = candidates[0];
  if (!top || top.confidence < 0.65) return "";

  const strongestOther = Math.max(0, ...candidates
    .filter(object => object.label !== top.label)
    .map(object => object.confidence));
  if (top.confidence - strongestOther < 0.15) return "";

  const article = /^[aeiou]/i.test(top.label) ? "an" : "a";
  const sighting = `I can make out what looks like ${article} ${top.label} in the frame.`;
  return /\b(hand|holding|hold)\b/i.test(question)
    ? `${sighting} I can’t tell whether that’s what you’re holding.`
    : sighting;
}
