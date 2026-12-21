# EchoSelf Digital Human Integration (Unity 6000 + EchoSelf Backend)

## Phase 1. Project Inspection Report

- **Target Unity Project:** `unity/` (`ProjectVersion.txt`: `6000.3.20f1 (c9ba695d4f07)`).
- **Render Pipeline:** Built-in Render Pipeline (`Packages/manifest.json` includes `animation`, `audio`, `imgui`, `jsonserialize`, `physics`, `unitywebrequest`, `unitywebrequestaudio` — no URP/HDRP package installed; retained Built-in pipeline cleanly).
- **Existing Backend (Next.js 16 + Python Sidecar):**
  - `/api/mentor` and `/api/mentor/voice` (`src/lib/avatar-command.ts`, timestamped Windows SAPI visemes).
  - `/api/avatar/conversation`, `/api/avatar/generate`, `/api/avatar` (local Whisper/YOLOv8/Chatterbox/Windows voices + personal memories + offline fallback).
- **Existing Reusable Components (`unity/Assets/AIAvatar/` before update):**
  - `LipSyncController.cs`, `AvatarAudioController.cs`, `AvatarPlaceholder.cs`, `Prefabs/Placeholder.prefab`.
- **Missing / Upgraded Components Completed in This Update:**
  - Dedicated modular C# controllers requested by spec: `AvatarEyeController.cs`, `AvatarEmotionController.cs`, `AvatarGestureController.cs`, `AvatarAnimationManager.cs`.
  - Built-in digital human shaders (`Shaders/DigitalHumanSkin.shader` wrap SSS + micro-pore detail, `DigitalHumanEye.shader` cornea reflection/wetness, `DigitalHumanHair.shader` anisotropic cutout hair cards).
  - Structured schema & asset specs (`Config/AvatarConfigSchema.json`).
  - Dual HTTP (`/api/mentor` + `/api/avatar/conversation`) and `ClientWebSocket` streaming support in `AvatarNetworkController.cs`.
  - `Editor/AvatarBuilder.cs` auto-generates `Materials/*.mat`, `Controllers/Mentor.controller` (`idle`, `listening`, `thinking`, `speaking`), and modular `Prefabs/Mentor.prefab`.
  - `Editor/MentorScene.cs` adds 3-point portrait studio lighting and headless verification method `VerifyAll()`.
- **Unity Runtime / Editor Environment Status:**
  - Checked system for Unity Editor and `pwsh`: neither `Unity.exe` nor PowerShell 7 (`pwsh`) was installed locally.
  - Installed `Unity Hub` via `winget`, verified `download.unity3d.com` serves `UnitySetup64-6000.3.20f1.exe` (`4.17 GB`) and `UnitySetup64-6000.7.1f1.exe` (`3.88 GB`), measured download throughput (`~800 KB/s`, ~75–85 minutes), and added resumable UAC installer script `unity/Installers/Install-Unity6000.ps1`.

---

## Phase 2. Architecture & Component Responsibilities

All scripts live under `EchoSelf.UnityAvatar` inside `Assets/AIAvatar/Scripts/` and `Assets/AIAvatar/Editor/`:

| Component | Responsibility |
| --- | --- |
| `AIAvatarController.cs` | Central orchestrator wiring Animator, Eye, Emotion, Gesture, Facial, and Audio controllers; handles `Apply(command, clip)` and `Interrupt()`. |
| `AvatarAnimationManager.cs` | Drives `Animator` states (`idle`, `listening`, `thinking`, `speaking`) via `CrossFadeInFixedTime` and smooth logical weights. |
| `AvatarEmotionController.cs` | Blends `neutral`, `happy`, `sad`, `angry`, `surprised`, `curious`, `thinking`, `concerned` with mutual-exclusion guards so expressions never fight lip sync. |
| `AvatarEyeController.cs` | Irregular single/double blinking, micro-saccade glances, `camera`/`left`/`right`/`down` gaze directives, and eye bone / placeholder transforms. |
| `AvatarGestureController.cs` | Additive Humanoid upper-body/head/shoulder/arm/hand/finger animations (`open_hand`, `hand_pointing`, `small_hand_movement`, `head_nod`, `head_shake`, `shoulder_movement`). |
| `FacialAnimationController.cs` | Discovers ARKit blendshapes across `SkinnedMeshRenderer[]` at runtime and blends lip visemes + emotion targets + eye blink/gaze. |
| `LipSyncController.cs` | Timed viseme track interpolation across `silence`, `AA`, `EE`, `IH`, `OH`, `OU`, `FV`, `MBP`, `L`, `TH`, `WQ`, `SS`, `SH`, `TD`, `KG`. |
| `AvatarAudioController.cs` | Sample-accurate `AudioSource` playback, viseme clock lookup, and Blackman-Harris FFT spectral fallback when viseme cues are absent. |
| `AvatarNetworkController.cs` | Supports `MentorHttp` (`/api/mentor` + `/api/mentor/voice`), `EchoSelfAvatarHttp` (`/api/avatar/conversation`), and `WebSocketStream` (`ClientWebSocket`). |
| `AvatarHarness.cs` | In-scene OnGUI test harness with emotion/gesture cycling, Ask, Interrupt, Clear, and BlendShape count readout. |
| `Editor/AvatarBuilder.cs` | Generates Built-in shaders/materials + `Controllers/Mentor.controller` + `Prefabs/Mentor.prefab` from a Humanoid character. |
| `Editor/MentorScene.cs` | Creates `Scenes/MentorTest.unity` with 3-point portrait studio lighting and runs headless validation (`VerifyAll`). |

---

## Phase 3. iPhone LiDAR Scan -> Blender -> Unity FBX Asset Spec

1. Capture neutral-expression iPhone TrueDepth/LiDAR scan under even, shadowless lighting + crisp multi-view reference photos.
2. In Blender: clean mesh, retopologize edge loops around lips & eyelids, unwrap UVs, and separate eyeballs, corneas, teeth, tongue, oral cavity, lashes, and hair cards.
3. Rig with Unity Humanoid skeleton (meters, feet at `(0,0,0)`, facing `+Z`, T-pose, Scale applied) including `Hips`, `Spine`, `Chest`, `Neck`, `Head`, `Shoulders`, `Arms`, `Hands`, `Fingers`, `Eyes`, `Jaw`, `Legs`, `Feet`.
4. Author ARKit blendshapes listed in `Config/AvatarConfigSchema.json` (`jawOpen`, `mouthClose`, `mouthPucker`, `mouthFunnel`, `mouthSmileLeft/Right`, `eyeBlinkLeft/Right`, etc.; neutral = `0`, peak = `100`).
5. Export FBX with Skin Weights and BlendShapes enabled; set Unity Model Importer to `Rig > Humanoid > Create From This Model` and assign `Materials/Skin_Template.mat`, `Eye_Template.mat`, and `Hair_Template.mat`.
6. Select the imported Humanoid FBX/prefab in Unity and run `Tools > EchoSelf > Build mentor from selected humanoid`, then `Tools > EchoSelf > Test selected mentor prefab`.

---

## Phase 4. Verification & Next Steps

- Updated `unity/verify.ps1` (compatible with built-in Windows PowerShell) and `unity/package.py` (packages `.cs`, `.prefab`, `.md`, `.shader`, `.mat`, `.json`, `.controller`, `.unity`).
- **Automated Checks Passed:**
  - `powershell -NoProfile -ExecutionPolicy Bypass -File unity/verify.ps1` passed (`11` runtime scripts + viseme timing assertions).
  - `python unity/package.py` passed (`EchoSelfAvatar.unitypackage` rebuilt and verified).
- **Remaining Steps Requiring Local User Action:**
  1. Run `powershell -ExecutionPolicy Bypass -File unity/Installers/Install-Unity6000.ps1` to finish downloading `UnitySetup64-6000.3.20f1.exe` (`4.17 GB`, ~80 min at ~800 KB/s), approve the UAC install prompt, and automatically run `MentorScene.VerifyAll`.
  2. Sign into Unity Hub to activate a Personal license, open `unity/` in Unity 6000, inspect `Scenes/MentorTest.unity`, and import your scanned iPhone LiDAR Humanoid FBX when ready.
