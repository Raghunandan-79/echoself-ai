using UnityEngine;

namespace EchoSelf.UnityAvatar
{
    /// <summary>
    /// Coordinates Unity Animator state transitions across idle, listening, thinking, and speaking.
    /// Safe when no RuntimeAnimatorController is attached (drives logical weights cleanly).
    /// </summary>
    public class AvatarAnimationManager : MonoBehaviour
    {
        public Animator animator;
        public bool driveStates = true;
        public float transitionSeconds = 0.18f;

        public string CurrentState { get; private set; } = "idle";
        public float ThinkWeight { get; private set; }
        public float ListenWeight { get; private set; }
        public float SpeakWeight { get; private set; }

        public void SetState(string nextState)
        {
            string normalized = string.IsNullOrEmpty(nextState) ? "idle" : nextState.Trim().ToLowerInvariant();
            if (CurrentState == normalized) return;

            CurrentState = normalized;
            if (driveStates && animator && animator.runtimeAnimatorController)
            {
                int hash = Animator.StringToHash("Base Layer." + normalized);
                if (animator.HasState(0, hash))
                {
                    animator.CrossFadeInFixedTime(hash, transitionSeconds);
                }
            }
        }

        public void TickWeights()
        {
            float dt = Time.deltaTime * 4.5f;
            ThinkWeight = Mathf.MoveTowards(ThinkWeight, CurrentState == "thinking" ? 1f : 0f, dt);
            ListenWeight = Mathf.MoveTowards(ListenWeight, CurrentState == "listening" ? 1f : 0f, dt);
            SpeakWeight = Mathf.MoveTowards(SpeakWeight, CurrentState == "speaking" ? 1f : 0f, dt);
        }
    }
}
