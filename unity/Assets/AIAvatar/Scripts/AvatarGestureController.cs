using UnityEngine;
using System.Collections.Generic;

namespace EchoSelf.UnityAvatar
{
    /// <summary>
    /// Applies smooth additive upper-body, head, shoulder, arm, hand, and finger gestures
    /// over Humanoid Animator bones without fighting Animator base pose evaluation.
    /// </summary>
    public class AvatarGestureController : MonoBehaviour
    {
        public bool driveBones = true;

        class BoneDriver
        {
            public Transform joint;
            public Quaternion original;
            public Quaternion applied;
            public Vector3 angle;
            public bool active;

            public void Restore()
            {
                if (active && joint && Quaternion.Angle(joint.localRotation, applied) < 0.01f)
                {
                    joint.localRotation = original;
                }
                active = false;
            }

            public void Move(Vector3 targetAngles)
            {
                if (!joint) return;
                angle = Vector3.Lerp(angle, targetAngles, 1f - Mathf.Exp(-14f * Time.deltaTime));
                original = joint.localRotation;
                applied = original * Quaternion.Euler(angle);
                joint.localRotation = applied;
                active = true;
            }
        }

        readonly Dictionary<HumanBodyBones, BoneDriver> bones = new Dictionary<HumanBodyBones, BoneDriver>();
        string activeGesture;
        float gestureStartedAt;

        public void Initialize(Animator animator, Transform placeholderHead)
        {
            bones.Clear();
            bool human = animator && animator.avatar && animator.avatar.isValid && animator.isHuman;
            foreach (HumanBodyBones id in System.Enum.GetValues(typeof(HumanBodyBones)))
            {
                if (id == HumanBodyBones.LastBone) continue;
                bones[id] = new BoneDriver { joint = human ? animator.GetBoneTransform(id) : null };
            }
            if (placeholderHead && bones.ContainsKey(HumanBodyBones.Head))
            {
                bones[HumanBodyBones.Head].joint = placeholderHead;
            }
        }

        public Transform GetHeadTransform()
        {
            return bones.TryGetValue(HumanBodyBones.Head, out var b) ? b.joint : null;
        }

        public void TriggerGesture(string gestureName)
        {
            activeGesture = gestureName;
            gestureStartedAt = Time.time;
        }

        public void ClearGesture()
        {
            activeGesture = null;
        }

        public void RestoreBones()
        {
            foreach (var b in bones.Values) b.Restore();
        }

        public void ApplyLateUpdate(string state, Vector2 look, float thinkWeight, float listenWeight)
        {
            if (!driveBones || bones.Count == 0) return;

            float t = Time.time;
            float age = t - gestureStartedAt;
            float beat = !string.IsNullOrEmpty(activeGesture) ? Mathf.Sin(Mathf.Clamp01(age / 1.4f) * Mathf.PI) : 0f;

            float nod = activeGesture == "head_nod" ? beat * Mathf.Sin(age * 9f) * 7f : 0f;
            float shake = activeGesture == "head_shake" ? beat * Mathf.Sin(age * 12f) * 9f : 0f;

            if (bones.TryGetValue(HumanBodyBones.Head, out var head))
            {
                head.Move(new Vector3(nod + listenWeight * 1.8f - look.y * 12f, shake + look.x * 13f, thinkWeight * 5f + Mathf.Sin(t * 1.3f)));
            }
            if (bones.TryGetValue(HumanBodyBones.Chest, out var chest))
            {
                chest.Move(new Vector3(Mathf.Sin(t * 2f) * 0.8f + listenWeight * 2f, 0f, 0f));
            }

            float shrug = activeGesture == "shoulder_movement" ? beat * 7f : 0f;
            if (bones.TryGetValue(HumanBodyBones.LeftShoulder, out var lSh)) lSh.Move(Vector3.forward * -shrug);
            if (bones.TryGetValue(HumanBodyBones.RightShoulder, out var rSh)) rSh.Move(Vector3.forward * shrug);

            bool point = activeGesture == "hand_pointing";
            float handAmp = beat * (point ? 1f : activeGesture == "open_hand" ? 0.8f : activeGesture == "small_hand_movement" ? 0.35f : 0f);
            if (bones.TryGetValue(HumanBodyBones.RightUpperArm, out var rUpper)) rUpper.Move(Vector3.right * (-23f * handAmp));
            if (bones.TryGetValue(HumanBodyBones.RightLowerArm, out var rLower)) rLower.Move(Vector3.up * (-30f * handAmp));
            if (bones.TryGetValue(HumanBodyBones.RightHand, out var rHand)) rHand.Move(Vector3.forward * (19f * handAmp));

            for (int i = (int)HumanBodyBones.RightIndexProximal; i <= (int)HumanBodyBones.RightLittleDistal; i++)
            {
                var boneKey = (HumanBodyBones)i;
                if (bones.TryGetValue(boneKey, out var finger))
                {
                    float curl = (point && i >= (int)HumanBodyBones.RightMiddleProximal) ? 30f : -5f;
                    finger.Move(Vector3.forward * (curl * handAmp));
                }
            }
        }
    }
}
