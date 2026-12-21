using System.IO;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;

namespace EchoSelf.UnityAvatar
{
    public static class AvatarBuilder
    {
        const string Root = "Assets/AIAvatar/";

        [MenuItem("Tools/EchoSelf/Setup Digital Human Materials & Controller")]
        public static RuntimeAnimatorController EnsureMaterialsAndController()
        {
            EnsureFolder("Materials");
            EnsureFolder("Controllers");

            CreateMatIfMissing(Root + "Materials/Skin_Template.mat", "EchoSelf/DigitalHumanSkin");
            CreateMatIfMissing(Root + "Materials/Eye_Template.mat", "EchoSelf/DigitalHumanEye");
            CreateMatIfMissing(Root + "Materials/Hair_Template.mat", "EchoSelf/DigitalHumanHair");

            string ctrlPath = Root + "Controllers/Mentor.controller";
            var existing = AssetDatabase.LoadAssetAtPath<RuntimeAnimatorController>(ctrlPath);
            if (!existing)
            {
                var controller = AnimatorController.CreateAnimatorControllerAtPath(ctrlPath);
                var sm = controller.layers[0].stateMachine;
                var idle = sm.AddState("idle");
                var listening = sm.AddState("listening");
                var thinking = sm.AddState("thinking");
                var speaking = sm.AddState("speaking");

                idle.writeDefaultValues = false;
                listening.writeDefaultValues = false;
                thinking.writeDefaultValues = false;
                speaking.writeDefaultValues = false;
                sm.defaultState = idle;

                existing = controller;
            }

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            return existing;
        }

        static void CreateMatIfMissing(string matPath, string shaderName)
        {
            if (File.Exists(matPath)) return;
            var shader = Shader.Find(shaderName) ?? Shader.Find("Standard");
            if (!shader) return;
            var mat = new Material(shader);
            AssetDatabase.CreateAsset(mat, matPath);
        }

        static void EnsureFolder(string subFolder)
        {
            if (!AssetDatabase.IsValidFolder(Root + subFolder))
            {
                AssetDatabase.CreateFolder("Assets/AIAvatar", subFolder);
            }
        }

        [MenuItem("Tools/EchoSelf/Build mentor from selected humanoid")]
        public static void Build()
        {
            var model = Selection.activeObject as GameObject;
            var source = model ? model.GetComponentInChildren<Animator>() : null;
            if (!model || !AssetDatabase.Contains(model) || !source || !source.avatar || !source.avatar.isValid || !source.isHuman)
            {
                EditorUtility.DisplayDialog("EchoSelf", "Select an imported Humanoid FBX or prefab with a valid Animator in the Project window.", "OK");
                return;
            }

            EnsureFolder("Prefabs");
            var defaultController = EnsureMaterialsAndController();
            var root = new GameObject("EchoSelf Mentor");
            try
            {
                var instance = (GameObject)PrefabUtility.InstantiatePrefab(model, root.transform);
                var animator = instance.GetComponentInChildren<Animator>();

                var driver = root.AddComponent<AIAvatarController>();
                driver.animator = animator;

                if (!animator.runtimeAnimatorController && defaultController)
                {
                    animator.runtimeAnimatorController = defaultController;
                    PrefabUtility.RecordPrefabInstancePropertyModifications(animator);
                    driver.driveStates = true;
                }

                root.GetComponent<FacialAnimationController>().meshes = instance.GetComponentsInChildren<SkinnedMeshRenderer>(true);
                root.GetComponent<AudioSource>().playOnAwake = false;
                root.AddComponent<AvatarNetworkController>();
                root.AddComponent<AvatarHarness>().enabled = false;

                string dest = AssetDatabase.GenerateUniqueAssetPath(Root + "Prefabs/Mentor.prefab");
                var saved = PrefabUtility.SaveAsPrefabAsset(root, dest);
                AssetDatabase.SaveAssets();
                if (saved) EditorGUIUtility.PingObject(saved);
                else Debug.LogError("Mentor prefab could not be saved.");
            }
            finally
            {
                Object.DestroyImmediate(root);
            }
        }
    }
}
