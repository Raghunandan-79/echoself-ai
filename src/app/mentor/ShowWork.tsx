import {useEffect,useRef,useState} from "react";
import { Camera, ImagePlus, X } from "lucide-react";
import { openVisionCamera,cameraIssue } from "@/lib/vision-camera";
import s from "./mentor.module.css";

export default function ShowWork({photo,onPhoto}:{photo:string;onPhoto:(src:string)=>void}) {
  const [camera,setCamera]=useState(false);
  const [issue,setIssue]=useState("");
  const video=useRef<HTMLVideoElement>(null);
  useEffect(()=>{
    if(!camera)return;
    const controller=new AbortController();
    let stream:MediaStream|null=null;
    openVisionCamera(navigator.mediaDevices,controller.signal).then(value=>{
      if(!value||controller.signal.aborted){value?.getTracks().forEach(t=>t.stop());return;}
      stream=value;
      if(video.current){
        video.current.muted=true;
        video.current.srcObject=stream;
        void video.current.play().catch(()=>{});
      }
    }).catch(e=>{if(!controller.signal.aborted){setIssue(cameraIssue(e,{}));setCamera(false);}});
    return ()=>{controller.abort();stream?.getTracks().forEach(t=>t.stop());};
  },[camera]);
  function capture(source:HTMLVideoElement|ImageBitmap,w:number,h:number) {
    if(!w||!h)return setIssue("Wait for the preview to load.");
    const scale=Math.min(1,1280/Math.max(w,h));
    const canvas=document.createElement("canvas");
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    canvas.getContext("2d")!.drawImage(source,0,0,canvas.width,canvas.height);
    const frame=canvas.toDataURL("image/jpeg",.82);
    if(frame.length>1900000)return setIssue("Choose a smaller image.");
    setIssue("");onPhoto(frame);setCamera(false);
  }
  return <div className={s.show}>
    {!photo && !camera && <>
      <button onClick={()=>{setIssue("");setCamera(true);}}><Camera size={16}/>Show project</button>
      <label><ImagePlus size={16}/>Attach image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={async e=>{
        const file=e.target.files?.[0]; e.target.value="";
        if(!file)return;
        if(file.size>12000000)return setIssue("Choose an image under 12 MB.");
        try{const bitmap=await createImageBitmap(file);capture(bitmap,bitmap.width,bitmap.height);bitmap.close();}
        catch{setIssue("Choose a valid PNG, JPEG or WebP image.");}
      }}/></label>
    </>}
    {camera && <><video muted autoPlay playsInline ref={video} onLoadedMetadata={e=>{void e.currentTarget.play().catch(()=>{});}}/><button onClick={()=>{const v=video.current;if(v)capture(v,v.videoWidth,v.videoHeight);}}>Capture</button><button onClick={()=>setCamera(false)}>Close camera</button></>}
    {photo && <><img src={photo} alt="Project attachment preview"/><small>One frame will go to campus AI with your next question.</small><button aria-label="Remove attachment" onClick={()=>onPhoto("")}><X size={16}/></button></>}
    {issue && <small role="status">{issue}</small>}
  </div>;
}
