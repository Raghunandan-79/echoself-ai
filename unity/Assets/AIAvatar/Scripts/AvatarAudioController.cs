using UnityEngine;

namespace EchoSelf.UnityAvatar
{
    [RequireComponent(typeof(AudioSource))]
    public class AvatarAudioController : MonoBehaviour
    {
        [Range(-150,150)] public int syncOffsetMs;
        AudioSource output;
        Viseme[] track;
        readonly float[] samples=new float[512], bins=new float[512];
        public bool Playing => output && output.isPlaying;
        public void Play(AudioClip clip, Viseme[] cues)
        {
            Stop();
            output=GetComponent<AudioSource>();
            output.clip=clip;
            output.loop=false;
            track=cues;
            output.Play();
        }
        public void Stop()
        {
            if(output) { output.Stop(); output.clip=null; }
            track=null;
        }
        public MouthPose Read()
        {
            if(!Playing) return default(MouthPose);
            if(track!=null && track.Length>0)
                return LipSyncController.Sample(track,1000f*output.timeSamples/output.clip.frequency+syncOffsetMs);
            output.GetOutputData(samples,0);
            float power=0;
            foreach(float n in samples) power+=n*n;
            float rms=Mathf.Sqrt(power/samples.Length);
            if(rms<.006f) return default(MouthPose);
            output.GetSpectrumData(bins,0,FFTWindow.BlackmanHarris);
            float bass=0,mid=0,high=0;
            for(int i=1;i<bins.Length;i++) {
                float hz=i*AudioSettings.outputSampleRate/(2f*bins.Length);
                if(hz<500) bass+=bins[i]; else if(hz<2000) mid+=bins[i]; else if(hz<6500) high+=bins[i];
            }
            float sum=bass+mid+high+.00001f;
            return new MouthPose(Mathf.Clamp01(rms*9)*(.25f+mid/sum),.6f*bass/sum,.45f*high/sum,.35f*high/sum);
        }
    }
}
