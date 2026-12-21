using System;

namespace EchoSelf.UnityAvatar
{
    [Serializable] public class AvatarCommand
    {
        public string text, emotion, gesture, gaze, animation_state, audio_reference;
        public Viseme[] visemes;
    }

    [Serializable] public class Viseme
    {
        public string shape;
        public int startMs, durationMs, id;
    }

    public struct MouthPose
    {
        public float jaw, round, stretch, bite, tongue, seal;
        public MouthPose(float j, float r=0, float s=0, float b=0, float t=0, float m=0)
        { jaw=j; round=r; stretch=s; bite=b; tongue=t; seal=m; }
    }

    public static class LipSyncController
    {
        static MouthPose Pose(string shape)
        {
            switch(shape) {
                case "AA": return new MouthPose(.72f);
                case "EE": return new MouthPose(.22f,0,.63f);
                case "IH": return new MouthPose(.36f,0,.32f);
                case "OH": return new MouthPose(.47f,.55f);
                case "OU": return new MouthPose(.22f,.78f);
                case "WQ": return new MouthPose(.12f,.86f);
                case "MBP": return new MouthPose(0,0,0,0,0,.8f);
                case "FV": return new MouthPose(.09f,0,.15f,.65f);
                case "TH": return new MouthPose(.17f,0,.18f,0,.24f);
                case "L": return new MouthPose(.26f,0,.18f,0,.1f);
                case "SS": return new MouthPose(.1f,0,.38f);
                case "SH": return new MouthPose(.18f,.32f);
                case "TD": return new MouthPose(.18f,0,.23f);
                case "KG": return new MouthPose(.32f);
                default: return default(MouthPose);
            }
        }

        public static MouthPose Sample(Viseme[] track, float ms)
        {
            int low=0, high=track==null ? 0 : track.Length;
            while(low<high) {
                int mid=(low+high)/2;
                if(track[mid].startMs<=ms) low=mid+1; else high=mid;
            }
            if(low==0) return default(MouthPose);
            var v=track[low-1];
            var next=low<track.Length ? track[low] : null;
            float end=Math.Min((float)v.startMs+v.durationMs,next==null ? float.MaxValue : next.startMs);
            if(ms>=end) return default(MouthPose);
            var a=Pose(v.shape);
            float window=Math.Min(a.jaw==0 ? 12f : 42f, v.durationMs*.4f);
            if(end-ms>=window) return a;
            var b=next!=null && next.startMs-end<20 ? Pose(next.shape) : default(MouthPose);
            float t=1-(end-ms)/window;
            t=t*t*(3-2*t);
            float u=1-t;
            return new MouthPose(a.jaw*u+b.jaw*t,a.round*u+b.round*t,a.stretch*u+b.stretch*t,
                a.bite*u+b.bite*t,a.tongue*u+b.tongue*t,a.seal*u+b.seal*t);
        }
    }
}
