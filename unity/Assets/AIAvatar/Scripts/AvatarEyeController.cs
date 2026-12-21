using UnityEngine;
using System.Collections.Generic;

namespace EchoSelf.UnityAvatar
{
    /// <summary>
    /// Controls natural eyelid blinking (irregular single/double blinks), micro-saccade glances,
    /// camera/target gaze tracking, and fallback primitive eye transforms.
    /// </summary>
    public class AvatarEyeController : MonoBehaviour
    {
        public Transform gazeTarget;
        public Transform leftEyeBone;
        public Transform rightEyeBone;
        public Transform placeholderLeftEye;
        public Transform placeholderRightEye;

        [Range(0f, 1f)] public float blinkIntervalMin = 2.2f;
        [Range(0.5f, 8f)] public float blinkIntervalMax = 5.4f;
        [Range(0f, 45f)] public float maxEyeYawDegrees = 18f;
        [Range(0f, 30f)] public float maxEyePitchDegrees = 12f;

        float nextBlinkAt;
        float blinkEndAt = -1f;
        bool doubleBlinkPending;
        float nextGlanceAt;
        Vector2 microGlance;
        Vector2 currentGaze;
        Camera mainCam;

        public float BlinkWeight { get; private set; }
        public Vector2 GazeOffset => currentGaze;

        void Awake()
        {
            mainCam = Camera.main;
            nextBlinkAt = Time.time + Random.Range(1.2f, 3.0f);
            nextGlanceAt = Time.time + Random.Range(0.8f, 2.2f);
        }

        public void Evaluate(string gazeDirective, Transform headTransform, bool isThinking)
        {
            float now = Time.time;

            // Organic irregular single + occasional double blink
            if (now >= nextBlinkAt && now > blinkEndAt)
            {
                blinkEndAt = now + 0.16f;
                if (!doubleBlinkPending && Random.value < 0.22f)
                {
                    doubleBlinkPending = true;
                    nextBlinkAt = now + 0.27f;
                }
                else
                {
                    doubleBlinkPending = false;
                    nextBlinkAt = now + Random.Range(blinkIntervalMin, Mathf.Max(blinkIntervalMin + 0.5f, blinkIntervalMax));
                }
            }

            if (now <= blinkEndAt)
            {
                float progress = 1f - Mathf.Clamp01((blinkEndAt - now) / 0.16f);
                BlinkWeight = Mathf.Sin(progress * Mathf.PI);
            }
            else
            {
                BlinkWeight = 0f;
            }

            if (now >= nextGlanceAt)
            {
                nextGlanceAt = now + Random.Range(0.7f, 2.4f);
                microGlance = new Vector2(Random.Range(-0.08f, 0.08f), Random.Range(-0.04f, 0.05f));
            }

            Vector2 desired = isThinking ? new Vector2(0.36f, 0.22f) : Vector2.zero;
            if (gazeDirective == "left")
            {
                desired = new Vector2(-0.65f, 0f);
            }
            else if (gazeDirective == "right")
            {
                desired = new Vector2(0.65f, 0f);
            }
            else if (gazeDirective == "down")
            {
                desired = new Vector2(0f, -0.58f);
            }
            else
            {
                if (!mainCam) mainCam = Camera.main;
                Transform target = gazeTarget ? gazeTarget : (mainCam ? mainCam.transform : null);
                if (target && headTransform)
                {
                    Vector3 dir = transform.InverseTransformDirection((target.position - headTransform.position).normalized);
                    desired += Vector2.ClampMagnitude(new Vector2(dir.x, dir.y), 0.65f);
                }
            }

            desired += microGlance;
            currentGaze = Vector2.Lerp(currentGaze, desired, 1f - Mathf.Exp(-11f * Time.deltaTime));

            ApplyBoneOrPlaceholder(leftEyeBone, placeholderLeftEye, -0.075f);
            ApplyBoneOrPlaceholder(rightEyeBone, placeholderRightEye, 0.075f);
        }

        void ApplyBoneOrPlaceholder(Transform eyeBone, Transform fallbackSphere, float restX)
        {
            if (eyeBone)
            {
                Quaternion lookRot = Quaternion.Euler(-currentGaze.y * maxEyePitchDegrees, currentGaze.x * maxEyeYawDegrees, 0f);
                eyeBone.localRotation = lookRot;
            }
            if (fallbackSphere)
            {
                fallbackSphere.localScale = new Vector3(0.036f, 0.045f * (1f - 0.96f * BlinkWeight), 0.032f);
                fallbackSphere.localPosition = new Vector3(restX + 0.018f * currentGaze.x, 0.045f + 0.012f * currentGaze.y, 0.166f);
            }
        }
    }
}
