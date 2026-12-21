using UnityEngine;

namespace EchoSelf.UnityAvatar
{
    public struct EmotionTargets
    {
        public float smile;
        public float frown;
        public float browInnerUp;
        public float browOuterUp;
        public float browDown;
        public float cheekSquint;
        public float eyeSquint;
        public float eyeWide;
        public float noseSneer;
    }

    /// <summary>
    /// Computes smoothly interpolated, mutually-consistent facial emotion blendshape targets
    /// across neutral, happy, sad, angry, surprised, curious, thinking, and concerned states.
    /// Prevents conflicting muscle channels (e.g. smile vs frown) from fighting simultaneously.
    /// </summary>
    public class AvatarEmotionController : MonoBehaviour
    {
        public string CurrentEmotion { get; private set; } = "neutral";
        [Range(0f, 1f)] public float emotionIntensity = 0.85f;

        EmotionTargets current;

        public void SetEmotion(string emotion)
        {
            CurrentEmotion = string.IsNullOrEmpty(emotion) ? "neutral" : emotion.Trim().ToLowerInvariant();
        }

        public EmotionTargets Evaluate(string overrideEmotion, MouthPose mouth)
        {
            string active = string.IsNullOrEmpty(overrideEmotion) ? CurrentEmotion : overrideEmotion.Trim().ToLowerInvariant();
            EmotionTargets target = default;

            // Scale down wide smile slightly when mouth is rounding/sealing for speech accuracy
            float mouthCompat = Mathf.Clamp01((1f - mouth.round * 0.65f) * (1f - mouth.seal * 0.75f));

            switch (active)
            {
                case "happy":
                    target.smile = 0.62f * mouthCompat;
                    target.cheekSquint = 0.42f;
                    target.browOuterUp = 0.14f;
                    break;
                case "sad":
                    target.frown = 0.46f * (1f - mouth.jaw * 0.5f);
                    target.browInnerUp = 0.52f;
                    target.eyeSquint = 0.18f;
                    break;
                case "angry":
                    target.frown = 0.24f * (1f - mouth.jaw * 0.4f);
                    target.browDown = 0.62f;
                    target.eyeSquint = 0.34f;
                    target.noseSneer = 0.28f;
                    break;
                case "surprised":
                    target.browInnerUp = 0.74f;
                    target.browOuterUp = 0.66f;
                    target.eyeWide = 0.60f;
                    break;
                case "curious":
                    target.browInnerUp = 0.34f;
                    target.browOuterUp = 0.44f;
                    target.smile = 0.14f * mouthCompat;
                    break;
                case "thinking":
                    target.browDown = 0.30f;
                    target.eyeSquint = 0.26f;
                    target.browInnerUp = 0.12f;
                    break;
                case "concerned":
                    target.frown = 0.22f * (1f - mouth.jaw * 0.4f);
                    target.browInnerUp = 0.48f;
                    target.cheekSquint = 0.10f;
                    break;
                default: // neutral: subtle approachable warmth
                    target.smile = 0.08f * mouthCompat;
                    break;
            }

            // Mutual exclusion guard: smile suppresses frown, browDown dampens browUp
            if (target.smile > 0.05f) target.frown = 0f;
            if (target.browDown > 0.2f) target.browOuterUp = 0f;

            float k = 1f - Mathf.Exp(-7.5f * Time.deltaTime);
            current.smile = Mathf.Lerp(current.smile, target.smile * emotionIntensity, k);
            current.frown = Mathf.Lerp(current.frown, target.frown * emotionIntensity, k);
            current.browInnerUp = Mathf.Lerp(current.browInnerUp, target.browInnerUp * emotionIntensity, k);
            current.browOuterUp = Mathf.Lerp(current.browOuterUp, target.browOuterUp * emotionIntensity, k);
            current.browDown = Mathf.Lerp(current.browDown, target.browDown * emotionIntensity, k);
            current.cheekSquint = Mathf.Lerp(current.cheekSquint, target.cheekSquint * emotionIntensity, k);
            current.eyeSquint = Mathf.Lerp(current.eyeSquint, target.eyeSquint * emotionIntensity, k);
            current.eyeWide = Mathf.Lerp(current.eyeWide, target.eyeWide * emotionIntensity, k);
            current.noseSneer = Mathf.Lerp(current.noseSneer, target.noseSneer * emotionIntensity, k);

            return current;
        }
    }
}
