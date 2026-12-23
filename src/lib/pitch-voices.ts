const samples={
  "en": "Welcome to Pitch Studio. Tell me about your startup idea.",
  "hi": "\u0928\u092e\u0938\u094d\u0924\u0947\u0964 \u092e\u0941\u091d\u0947 \u0905\u092a\u0928\u0947 \u0938\u094d\u091f\u093e\u0930\u094d\u091f\u0905\u092a \u0915\u0947 \u092c\u093e\u0930\u0947 \u092e\u0947\u0902 \u092c\u0924\u093e\u0907\u090f\u0964",
  "doi": "\u0928\u092e\u0938\u094d\u0915\u093e\u0930\u0964 \u0905\u092a\u0928\u0947 \u0938\u094d\u091f\u093e\u0930\u094d\u091f\u0905\u092a \u0926\u0947 \u092c\u093e\u0930\u0947 \u091a \u0926\u0938\u094d\u0938\u094b\u0964",
  "ur": "\u0633\u0644\u0627\u0645\u06d4 \u0645\u062c\u06be\u06d2 \u0627\u067e\u0646\u06d2 \u06a9\u0627\u0631\u0648\u0628\u0627\u0631\u06cc \u062e\u06cc\u0627\u0644 \u06a9\u06d2 \u0628\u0627\u0631\u06d2 \u0645\u06cc\u06ba \u0628\u062a\u0627\u0626\u06cc\u06ba\u06d4",
  "ks": "\u0622\u062f\u0627\u0628\u06d4 \u067e\u0646\u0646\u06c1 \u06a9\u0627\u0631\u0648\u0628\u0627\u0631\u0686 \u06a9\u064e\u062a\u06be \u06a9\u0654\u0631\u0650\u0648\u06d4"
};

const groups = [
  ["Indian English","en","hf_beta hf_alpha hm_omega hm_psi"],
  ["American English","en","af_heart af_bella af_nicole af_aoede af_kore af_sarah af_alloy af_nova af_sky af_jessica af_river am_michael am_fenrir am_puck am_echo am_eric am_liam am_onyx am_adam"],
  ["British English","en","bf_emma bf_isabella bf_alice bf_lily bm_george bm_fable bm_lewis bm_daniel"],
  ["Hindi","hi","hi_divya hi_rohit"],
  ["Dogri","doi","doi_female doi_karan"],
  ["Urdu","ur","ur_default"],
  ["Kashmiri","ks","ks_default"]
] as const;

export const voices=groups.flatMap(([language,code,ids])=>ids.split(" ").map(id=>{
  const name=id.split("_")[1];
  return {id,language,code,sample:samples[code],label:language+" · "+name[0].toUpperCase()+name.slice(1)+(code==="ks"?" (experimental)":"")};
}));
export type PitchVoice=typeof voices[number];
export function voiceFor(id:unknown){return voices.find(v=>v.id===id);}
export function sttFor(voice:PitchVoice){
  return voice.code==="en"?{backend:"whisper" as const}:{backend:"indic" as const,language:voice.code};
}
