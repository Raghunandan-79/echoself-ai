using UnityEngine;

namespace EchoSelf.UnityAvatar
{
    /// <summary>
    /// Central coordinator for EchoSelf digital human behavior. Coordinates Animator states,
    /// facial expressions, eye gaze/blinking, lip-sync audio playback, and upper-body gestures.
    /// </summary>
    [RequireComponent(typeof(AvatarAudioController), typeof(FacialAnimationController))]
    public class AIAvatarController : MonoBehaviour
    {
        public Animator animator;
        public Transform gazeTarget;
        public Transform placeholderHead;
        public bool driveBones = true;
        public bool driveStates = true;

        AvatarAudioController speech;
        FacialAnimationController face;
        AvatarAnimationManager animManager;
        AvatarEmotionController emotionCtrl;
        AvatarGestureController gestureCtrl;
        AvatarEyeController eyeCtrl;

        string gazeDirective;

        public string State => animManager ? animManager.CurrentState : "idle";
        public string Emotion => emotionCtrl ? emotionCtrl.CurrentEmotion : "neutral";

        void Awake()
        {
            speech = GetComponent<AvatarAudioController>();
            face = GetComponent<FacialAnimationController>();
            if (!animator) animator = GetComponentInChildren<Animator>();

            animManager = EnsureComponent<AvatarAnimationManager>();
            emotionCtrl = EnsureComponent<AvatarEmotionController>();
            gestureCtrl = EnsureComponent<AvatarGestureController>();
            eyeCtrl = EnsureComponent<AvatarEyeController>();

            animManager.animator = animator;
            animManager.driveStates = driveStates;

            gestureCtrl.driveBones = driveBones;
            gestureCtrl.Initialize(animator, placeholderHead);

            if (animator && animator.isHuman && animator.avatar && animator.avatar.isValid)
            {
                eyeCtrl.leftEyeBone = animator.GetBoneTransform(HumanBodyBones.LeftEye);
                eyeCtrl.rightEyeBone = animator.GetBoneTransform(HumanBodyBones.RightEye);
            }
            if (face)
            {
                eyeCtrl.placeholderLeftEye = face.leftEye;
                eyeCtrl.placeholderRightEye = face.rightEye;
            }
            eyeCtrl.gazeTarget = gazeTarget;
        }

        void Start()
        {
            // Re-bind after runtime AddComponent callers (e.g. AvatarPlaceholder) set placeholderHead/animator post-Awake.
            if (gestureCtrl && placeholderHead && !gestureCtrl.GetHeadTransform())
            {
                gestureCtrl.Initialize(animator, placeholderHead);
            }
        }

        T EnsureComponent<T>() where T : Component
        {
            var existing = GetComponent<T>();
            return existing ? existing : gameObject.AddComponent<T>();
        }

        public void SetState(string state)
        {
            if (animManager)
            {
                animManager.driveStates = driveStates;
                animManager.SetState(state);
            }
        }

        public void Apply(AvatarCommand command, AudioClip clip = null)
        {
            Interrupt();
            if (command == null) return;

            if (emotionCtrl) emotionCtrl.SetEmotion(command.emotion ?? "neutral");
            if (gestureCtrl) gestureCtrl.TriggerGesture(command.gesture);
            gazeDirective = command.gaze;

            if (clip && speech)
            {
                speech.Play(clip, command.visemes);
                SetState("speaking");
            }
            else
            {
                string st = command.animation_state == "thinking"
                    ? "thinking"
                    : command.animation_state == "idle"
                        ? "idle"
                        : "listening";
                SetState(st);
            }
        }

        public void Interrupt()
        {
            if (speech) speech.Stop();
            if (emotionCtrl) emotionCtrl.SetEmotion("neutral");
            if (gestureCtrl) gestureCtrl.ClearGesture();
            gazeDirective = null;
            SetState("listening");
        }

        void Update()
        {
            if (gestureCtrl) gestureCtrl.RestoreBones();
            if (State == "speaking" && speech && !speech.Playing && !AudioListener.pause)
            {
                Interrupt();
            }
        }

        void OnDisable()
        {
            Interrupt();
            if (gestureCtrl) gestureCtrl.RestoreBones();
        }

        void LateUpdate()
        {
            if (animManager)
            {
                animManager.driveStates = driveStates;
                animManager.TickWeights();
            }
            if (eyeCtrl)
            {
                eyeCtrl.gazeTarget = gazeTarget;
                eyeCtrl.Evaluate(gazeDirective, gestureCtrl ? gestureCtrl.GetHeadTransform() : null, State == "thinking");
            }

            MouthPose mouth = speech ? speech.Read() : default;
            EmotionTargets emo = emotionCtrl
                ? emotionCtrl.Evaluate(State == "thinking" ? "thinking" : null, mouth)
                : default;

            if (face)
            {
                face.ApplyPose(
                    mouth,
                    emo,
                    eyeCtrl ? eyeCtrl.GazeOffset : Vector2.zero,
                    eyeCtrl ? eyeCtrl.BlinkWeight : 0f
                );
            }

            if (gestureCtrl)
            {
                gestureCtrl.driveBones = driveBones;
                gestureCtrl.ApplyLateUpdate(
                    State,
                    eyeCtrl ? eyeCtrl.GazeOffset : Vector2.zero,
                    animManager ? animManager.ThinkWeight : 0f,
                    animManager ? animManager.ListenWeight : 0f
                );
            }
        }
    }
}
