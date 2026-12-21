$ErrorActionPreference = "Stop"
$root = Join-Path $PSScriptRoot "Assets/AIAvatar"
Add-Type -Path (Join-Path $root "Scripts/LipSyncController.cs")
$track = [EchoSelf.UnityAvatar.Viseme[]]@(
    @{shape="MBP";startMs=10;durationMs=80},
    @{shape="AA";startMs=90;durationMs=100},
    @{shape="OU";startMs=190;durationMs=70}
)
function Read-MouthPose([float]$time) { [EchoSelf.UnityAvatar.LipSyncController]::Sample($track, $time) }
if ((Read-MouthPose 0).jaw -ne 0 -or (Read-MouthPose 20).seal -lt .7 -or
    (Read-MouthPose 90).jaw -lt .7 -or (Read-MouthPose 180).round -le 0 -or
    (Read-MouthPose 210).round -lt .7 -or (Read-MouthPose 270).jaw -ne 0) {
    throw "Mouth timing regression"
}
$expectedScripts = @(
    "AIAvatarController.cs",
    "AvatarAnimationManager.cs",
    "AvatarAudioController.cs",
    "AvatarEmotionController.cs",
    "AvatarEyeController.cs",
    "AvatarGestureController.cs",
    "AvatarHarness.cs",
    "AvatarNetworkController.cs",
    "AvatarPlaceholder.cs",
    "FacialAnimationController.cs",
    "LipSyncController.cs"
)
foreach ($s in $expectedScripts) {
    if (-not (Test-Path (Join-Path $root "Scripts/$s"))) { throw "Missing script: $s" }
}
"Standalone C# mouth sampler and modular script check passed ($($expectedScripts.Count) runtime scripts)"
