using UnityEngine;
using System.Collections.Generic;

namespace EchoSelf.UnityAvatar
{
    /// <summary>
    /// Discovers ARKit-compatible facial blendshapes on SkinnedMeshRenderers at runtime
    /// and blends lip-sync visemes, emotional expressions, blinking, and gaze simultaneously.
    /// </summary>
    public class FacialAnimationController : MonoBehaviour
    {
        public SkinnedMeshRenderer[] meshes;
        public Transform mouth, leftEye, rightEye;
        [Range(0f, 1f)] public float intensity = 0.85f;
        public int Channels => channels.Count;

        class Channel
        {
            public SkinnedMeshRenderer mesh;
            public int index;
            public string key;
            public float weight;
            public float rest;
        }

        readonly List<Channel> channels = new List<Channel>();
        static readonly string[] keys =
        {
            "jawopen", "mouthclose", "mouthpucker", "mouthfunnel", "mouthrolllower", "tongueout",
            "mouthstretch", "mouthsmile", "mouthfrown", "browinnerup", "browouterup", "browdown",
            "cheeksquint", "nosesneer", "eyeblink", "eyewide", "eyesquint",
            "eyelookup", "eyelookdown", "eyelookin", "eyelookout"
        };

        float open, smile;

        void Start()
        {
            RefreshBindings();
        }

        public void RefreshBindings()
        {
            channels.Clear();
            if (meshes == null || meshes.Length == 0)
            {
                meshes = GetComponentsInChildren<SkinnedMeshRenderer>(true);
            }
            if (meshes == null) return;

            foreach (var mesh in meshes)
            {
                if (!mesh || !mesh.sharedMesh) continue;
                int count = mesh.sharedMesh.blendShapeCount;
                for (int i = 0; i < count; i++)
                {
                    string name = mesh.sharedMesh.GetBlendShapeName(i).ToLowerInvariant().Replace("_", "").Replace(".", "");
                    foreach (string key in keys)
                    {
                        bool isLeft = name.EndsWith(key + "left") || name.EndsWith(key + "l");
                        bool isRight = name.EndsWith(key + "right") || name.EndsWith(key + "r");
                        if (!isLeft && !isRight && !name.EndsWith(key)) continue;

                        if (key == "eyelookin" || key == "eyelookout")
                        {
                            Bind(isLeft == (key == "eyelookin") ? "right" : "left", mesh, i);
                        }
                        else
                        {
                            Bind(key, mesh, i);
                        }
                        break;
                    }
                }
            }

            if (Channels == 0 && !mouth)
            {
                Debug.LogWarning("FacialAnimationController: No ARKit facial blendshapes found on meshes.", this);
            }
        }

        void Bind(string key, SkinnedMeshRenderer mesh, int index)
        {
            channels.Add(new Channel
            {
                mesh = mesh,
                index = index,
                key = key,
                rest = mesh.GetBlendShapeWeight(index)
            });
        }

        void OnDisable()
        {
            foreach (var c in channels)
            {
                if (c.mesh)
                {
                    c.mesh.SetBlendShapeWeight(c.index, c.rest);
                    c.weight = 0f;
                }
            }
        }

        /// <summary>
        /// Modular pipeline pose update driven by LipSync, EmotionController, and EyeController.
        /// </summary>
        public void ApplyPose(MouthPose m, EmotionTargets emo, Vector2 gaze, float blink)
        {
            foreach (var c in channels)
            {
                if (!c.mesh) continue;
                float w = 0f;
                float speed = 12f;

                switch (c.key)
                {
                    case "jawopen": w = m.jaw; speed = 60f; break;
                    case "mouthclose": w = m.seal; speed = 75f; break;
                    case "mouthpucker": w = m.round * 0.78f; speed = 42f; break;
                    case "mouthfunnel": w = m.round * m.jaw; speed = 42f; break;
                    case "mouthstretch": w = m.stretch; speed = 42f; break;
                    case "mouthrolllower": w = m.bite; speed = 55f; break;
                    case "tongueout": w = m.tongue; speed = 50f; break;
                    case "mouthsmile": w = emo.smile; break;
                    case "mouthfrown": w = emo.frown; break;
                    case "browinnerup": w = emo.browInnerUp; break;
                    case "browouterup": w = emo.browOuterUp; break;
                    case "browdown": w = emo.browDown; break;
                    case "cheeksquint": w = emo.cheekSquint; break;
                    case "nosesneer": w = emo.noseSneer; break;
                    case "eyesquint": w = emo.eyeSquint; break;
                    case "eyewide": w = emo.eyeWide * (1f - blink); break;
                    case "eyeblink": w = blink; speed = 90f; break;
                    case "left": w = -gaze.x; break;
                    case "right": w = gaze.x; break;
                    case "eyelookup": w = gaze.y; break;
                    case "eyelookdown": w = -gaze.y; break;
                }

                float scale = c.key == "eyeblink" ? 1f : intensity;
                c.weight = Mathf.Lerp(c.weight, Mathf.Clamp01(w) * 100f * scale, 1f - Mathf.Exp(-speed * Time.deltaTime));
                c.mesh.SetBlendShapeWeight(c.index, c.weight);
            }

            if (mouth)
            {
                open = Mathf.Lerp(open, m.jaw, 1f - Mathf.Exp(-50f * Time.deltaTime));
                smile = Mathf.Lerp(smile, emo.smile, 1f - Mathf.Exp(-10f * Time.deltaTime));
                mouth.localScale = new Vector3(0.11f + 0.06f * (smile + m.stretch - m.round), 0.009f + 0.084f * open, 0.025f);
            }
        }
    }
}
