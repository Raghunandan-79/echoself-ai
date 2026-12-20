const sharp=require('sharp');
const selected=[0,9,8,1,66,31,33,6,4,5,16,7,19,14,9,20,60,44,26,8,3,49,35,1,61,25,48,28,71,27,45,2];
(async()=>{
const low=[],high=[],base=[];
for(let n=0;n<32;n++){
 const j=selected[n], x=n%8,y=n>>3;
 const img=sharp('tmp/poses.png').extract({left:j%8*96,top:Math.floor(j/8)*64,width:96,height:64});
 const tile=await img.png().toBuffer();
 low.push({input:tile,left:x*96,top:y*64});
 if(!y)base.push(low.at(-1));
 const frame=n?sharp(tile).resize(360,240).extract({left:52,top:68,width:256,height:128}).sharpen({sigma:1.2}):sharp('public/avatars/faculty.png').extract({left:482,top:470,width:256,height:128});
 high.push({input:await frame.png().toBuffer(),left:x*256,top:y*128});
}
for(const [width,height,tiles,path] of [[768,256,low,'python/faculty-poses.png'],[2048,512,high,'public/avatars/faculty-native.png'],[768,64,base,'public/avatars/faculty-speech.png']]) await sharp({create:{width,height,channels:3,background:'black'}}).composite(tiles).removeAlpha().png().toFile(path)
})();
