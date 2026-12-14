import type { YoloDetectedObject } from "./local-engine";

export function asksForObjectLabel(text: string) {
  const asksForObject = /\b(holding|hold|in my hand|object|showing|what is this|what's this|what is that|what's that|what (?:can|do) you see|identify|name this)\b/i;
  const asksForDetails = /\b(read|solve|answer|math|calculate|equation|text|written|word|brand|logo|model|company|color|colour|explain|why|how|mean|meaning|count|many|say|where|which|like)\b/i;
  return asksForObject.test(text) && !asksForDetails.test(text);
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
