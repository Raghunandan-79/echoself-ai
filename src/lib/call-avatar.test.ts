import {expect,test} from "bun:test";
import {alignFace,callPhoto,callVoice,isCloneId} from "./call-avatar";
import {presets} from "./avatar-presets";

test("portrait alignment preserves image-space anchors",()=>{
  const face=alignFace(800,900,[[290,300],[490,302],[330,478],[446,480]]);
  expect(face?.mouthLeft).toEqual([446,480]);
  expect(face?.rightEye).toEqual([290,300]);
  expect(face?.faceBox?.[2]).toBe(480);
});
test("incomplete, reversed and misplaced lip anchors cannot be saved",()=>{
  expect(alignFace(800,900,[])).toBeNull();
  expect(alignFace(800,900,[[290,300],[490,302],[446,480],[330,478]])).toBeNull();
  expect(alignFace(800,900,[[290,300],[490,302],[330,180],[446,180]])).toBeNull();
});
test("custom portraits use local jpeg data and retain preset URLs",()=>{
  const a={...presets[0],portrait:"data:image/jpeg;base64,AAAA"};
  expect(callPhoto(a)).toBe(a.portrait);
  expect(callPhoto(presets[0])).toBe("/avatars/meera.png");
});

test("a saved clone overrides the mentor voice only for that avatar",()=>{
  const id="local_0123456789ab";
  expect(callVoice(id,"local_123456789abc",false)).toBe(id);
  expect(callVoice("illustrated",id,false)).toBe(id);
  expect(callVoice("preset_meera","",true)).toBe("preset_meera");
  expect(callVoice("preset_kabir","",false)).toBe("");
  expect(isCloneId("local_win_zira")).toBe(false);
  expect(callVoice("custom_unknown","",true)).toBe("");
});
