using UnityEngine;

namespace EchoSelf.UnityAvatar
{
    public class AvatarHarness : MonoBehaviour
    {
        public string question = "How can I validate my project idea?";
        AvatarNetworkController api;
        AIAvatarController avatar;
        FacialAnimationController face;

        static readonly string[] Emotions = { "happy", "curious", "surprised", "thinking", "concerned", "sad", "angry", "neutral" };
        static readonly string[] Gestures = { "head_nod", "open_hand", "hand_pointing", "small_hand_movement", "shoulder_movement", "head_shake" };
        int emoIdx, gestIdx;

        void Start()
        {
            api = GetComponent<AvatarNetworkController>();
            avatar = GetComponent<AIAvatarController>();
            face = GetComponent<FacialAnimationController>();
        }

        void OnGUI()
        {
            if (!api || !avatar) return;
            GUILayout.BeginArea(new Rect(12, 12, Mathf.Min(360, Screen.width - 24), Screen.height - 24), GUI.skin.box);
            GUILayout.Label($"State: {avatar.State} | Emotion: {avatar.Emotion} | {api.Status}");
            GUILayout.Label($"Face BlendShapes: {(face ? face.Channels : 0)} | Mode: {api.backendMode}");
            question = GUILayout.TextField(question, 1200);
            if (GUILayout.Button("Ask AI Avatar")) api.Ask(question);
            if (GUILayout.Button("Interrupt")) api.Cancel();
            if (GUILayout.Button("Clear Conversation")) api.ClearConversation();
            if (GUILayout.Button($"Cycle Emotion ({Emotions[emoIdx]})"))
            {
                api.Cancel();
                avatar.Apply(new AvatarCommand
                {
                    emotion = Emotions[emoIdx],
                    gesture = Gestures[gestIdx],
                    gaze = "camera",
                    animation_state = "listening"
                });
                emoIdx = (emoIdx + 1) % Emotions.Length;
            }
            if (GUILayout.Button($"Trigger Gesture ({Gestures[gestIdx]})"))
            {
                api.Cancel();
                avatar.Apply(new AvatarCommand
                {
                    emotion = Emotions[emoIdx],
                    gesture = Gestures[gestIdx],
                    gaze = "camera",
                    animation_state = "speaking"
                });
                gestIdx = (gestIdx + 1) % Gestures.Length;
            }
            GUILayout.Label(api.Reply ?? "");
            GUILayout.EndArea();
        }
    }
}
