using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace EchoSelf.UnityAvatar
{
    public static class MentorScene
    {
        const string Root = "Assets/AIAvatar/";
        const string TestScene = Root + "Scenes/MentorTest.unity";
        const string Iman = Root + "Models/Iman.fbx";

        [MenuItem("Tools/EchoSelf/Test Iman")]
        public static void TestIman()
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode || !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            EnsureFolder();
            Create(Iman, AssetDatabase.GenerateUniqueAssetPath(Root + "Scenes/ImanTest.unity"));
        }

        static GameObject PrepareIman(GameObject model)
        {
            var root = new GameObject("Iman mentor");
            model.transform.SetParent(root.transform, false);
            var nodes = model.GetComponentsInChildren<Transform>();
            var head = Array.Find(nodes, t => t.name == "Head");
            var pupil = Array.Find(nodes, t => t.name.StartsWith("Pupil"));
            if (!head || !pupil) throw new InvalidOperationException("Iman needs the Head and Pupil transforms.");
            if (pupil.position.z < head.position.z) root.transform.Rotate(0, 180, 0);
            var parts = model.GetComponentsInChildren<Renderer>();
            var bounds = parts[0].bounds;
            foreach (var part in parts) bounds.Encapsulate(part.bounds);
            float scale = 1.08f / bounds.size.y;
            root.transform.localScale = Vector3.one * scale;
            root.transform.position = new Vector3(.24f, 1.46f, 0) - bounds.center * scale;
            root.AddComponent<AudioSource>().playOnAwake = false;
            var mentor = root.AddComponent<AIAvatarController>();
            mentor.placeholderHead = head;
            mentor.driveStates = false;
            root.AddComponent<AvatarNetworkController>();
            root.AddComponent<AvatarHarness>();
            return root;
        }

        [MenuItem("Tools/EchoSelf/Open mentor test")]
        public static void Open()
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode)
                throw new InvalidOperationException("Exit Play mode before creating the test scene.");
            if (!Application.isBatchMode && !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            if (File.Exists(TestScene))
            {
                EditorSceneManager.OpenScene(TestScene, OpenSceneMode.Single);
                return;
            }
            Create(Root + "Prefabs/Placeholder.prefab", TestScene);
        }

        [MenuItem("Tools/EchoSelf/Test selected mentor prefab")]
        public static void TestSelected()
        {
            var selected = Selection.activeObject as GameObject;
            if (!selected || !AssetDatabase.Contains(selected) || !selected.GetComponent<AvatarNetworkController>())
            {
                EditorUtility.DisplayDialog("EchoSelf", "Select a generated Mentor prefab in the Project window.", "OK");
                return;
            }
            var path = AssetDatabase.GetAssetPath(selected);
            if (EditorApplication.isPlayingOrWillChangePlaymode || !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            EnsureFolder();
            Create(path, AssetDatabase.GenerateUniqueAssetPath(Root + "Scenes/HumanoidTest.unity"));
        }

        static void EnsureFolder()
        {
            if (!AssetDatabase.IsValidFolder(Root + "Scenes"))
            {
                AssetDatabase.CreateFolder("Assets/AIAvatar", "Scenes");
            }
        }

        static void Create(string asset, string path)
        {
            EnsureFolder();
            AvatarBuilder.EnsureMaterialsAndController();

            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(asset);
            if (!prefab || (asset != Iman && !prefab.GetComponent<AvatarPlaceholder>() && !prefab.GetComponent<AvatarNetworkController>()))
                throw new InvalidOperationException("Missing mentor prefab or script at " + asset);

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var character = (GameObject)PrefabUtility.InstantiatePrefab(prefab, scene);
            if (asset == Iman) character = PrepareIman(character);
            var harness = character.GetComponent<AvatarHarness>();
            if (harness)
            {
                harness.enabled = true;
                if (asset != Iman) PrefabUtility.RecordPrefabInstancePropertyModifications(harness);
            }

            var cam = new GameObject("Mentor camera", typeof(Camera), typeof(AudioListener)).GetComponent<Camera>();
            cam.tag = "MainCamera";
            cam.transform.position = new Vector3(0.24f, 1.46f, 2.15f);
            cam.transform.rotation = Quaternion.Euler(0f, 180f, 0f);
            cam.fieldOfView = 32f;
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.045f, 0.09f, 0.09f);

            // Soft 3-point portrait studio lighting for Built-in Digital Human skin/eye/hair shading
            var key = new GameObject("Studio Key Light").AddComponent<Light>();
            key.type = LightType.Directional;
            key.transform.rotation = Quaternion.Euler(28f, 148f, 0f);
            key.color = new Color(1.0f, 0.96f, 0.91f);
            key.intensity = 1.15f;
            key.shadows = LightShadows.Soft;

            var fill = new GameObject("Studio Fill Light").AddComponent<Light>();
            fill.type = LightType.Directional;
            fill.transform.rotation = Quaternion.Euler(14f, -135f, 0f);
            fill.color = new Color(0.84f, 0.92f, 1.0f);
            fill.intensity = 0.48f;

            var rim = new GameObject("Studio Rim Light").AddComponent<Light>();
            rim.type = LightType.Directional;
            rim.transform.rotation = Quaternion.Euler(22f, -20f, 0f);
            rim.color = new Color(0.90f, 0.97f, 1.0f);
            rim.intensity = 0.55f;

            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.36f, 0.40f, 0.42f);

            if (!EditorSceneManager.SaveScene(scene, path))
                throw new IOException("Could not save " + path);
            Debug.Log("EchoSelf scene created at " + path);
        }

        // Batchmode verification entrypoint: builds shaders/materials/controller/test scene and validates modular runtime.
        public static void VerifyAll()
        {
            var ctrl = AvatarBuilder.EnsureMaterialsAndController();
            if (!ctrl) throw new Exception("Failed to create Mentor.controller");

            Create(Root + "Prefabs/Placeholder.prefab", TestScene);

            var track = new[]
            {
                new Viseme { shape = "MBP", startMs = 10, durationMs = 80 },
                new Viseme { shape = "AA", startMs = 90, durationMs = 100 },
                new Viseme { shape = "OU", startMs = 190, durationMs = 70 }
            };
            var p0 = LipSyncController.Sample(track, 20f);
            var p1 = LipSyncController.Sample(track, 110f);
            var p2 = LipSyncController.Sample(track, 210f);
            if (p0.seal < 0.7f || p1.jaw < 0.7f || p2.round < 0.7f)
                throw new Exception("LipSyncController viseme timing check failed inside Unity!");

            var temp = new GameObject("VerifyHarness");
            try
            {
                temp.AddComponent<AudioSource>();
                temp.AddComponent<FacialAnimationController>();
                var ai = temp.AddComponent<AIAvatarController>();
                var net = temp.AddComponent<AvatarNetworkController>();
                ai.Apply(new AvatarCommand { emotion = "happy", gesture = "open_hand", gaze = "camera", animation_state = "listening" });
                if (ai.Emotion != "happy" || net == null)
                    throw new Exception("AIAvatarController integration test failed!");
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(temp);
            }

            Debug.Log("ECHO_SELF_UNITY_VERIFIED: Shaders, materials, controller, MentorTest scene, and modular C# checks passed.");
        }

        // Batch entry point. Build only the isolated scene without changing the host's build list.
        public static void BuildWindows()
        {
            Open();
            var path = Path.GetFullPath("Builds/EchoSelf/EchoSelf.exe");
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            var result = BuildPipeline.BuildPlayer(new[] { TestScene }, path, BuildTarget.StandaloneWindows64, BuildOptions.None);
            if (result.summary.result != BuildResult.Succeeded)
                throw new Exception("EchoSelf build failed. Check the Editor log.");
        }
    }
}
