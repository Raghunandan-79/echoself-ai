export async function listVisionCameras(devices: MediaDevices | undefined) {
  try {
    return (await devices?.enumerateDevices() ?? []).filter(device => device.kind === "videoinput");
  } catch {
    return [];
  }
}

export function cameraIssue(error: unknown, options: { cameraId?: string; cameras?: MediaDeviceInfo[] } = {}) {
  const name = error instanceof Error ? error.name : "";
  const available = options.cameras ?? [];
  const selected = available.find(device => device.deviceId === options.cameraId);
  const obsOnly = available.length > 0 && available.every(device => /OBS Virtual Camera/i.test(device.label));
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Camera permission was denied. Allow Camera in the browser’s site settings, then try again.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "This camera isn’t available. Check that your webcam is enabled in Windows, then select it from the camera list.";
  }
  if (name === "NotReadableError" || name === "AbortError") {
    if (obsOnly || /OBS Virtual Camera/i.test(selected?.label ?? "")) {
      return "OBS Virtual Camera could not start. Start Virtual Camera in OBS, or select a built-in or USB webcam.";
    }
    return "The camera couldn’t start. Select another camera, or close the apps using this webcam and retry.";
  }
  return "Could not start the camera. Try opening EchoSelf on localhost or HTTPS.";
}

export async function openVisionCamera(devices: MediaDevices | undefined, signal: AbortSignal, cameraId = "") {
  if (!devices?.getUserMedia) throw new Error("Camera access is unavailable.");
  if (signal.aborted) return null;
  const selected = cameraId ? { deviceId: { exact: cameraId } } : {};
  let stream: MediaStream;
  try {
    stream = await devices.getUserMedia({
      video: { ...selected, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } },
      audio: false,
    });
  } catch (error) {
    if (signal.aborted) return null;
    if (!(error instanceof Error) || !["OverconstrainedError", "NotReadableError", "AbortError"].includes(error.name)) throw error;
    // Some camera drivers can open their default mode even when a preferred format fails.
    stream = await devices.getUserMedia({ video: cameraId ? selected : true, audio: false });
  }
  if (signal.aborted) {
    stream.getTracks().forEach(track => track.stop());
    return null;
  }
  if (!stream.getVideoTracks().some(track => track.readyState === "live")) {
    stream.getTracks().forEach(track => track.stop());
    throw new DOMException("No live camera track.", "NotReadableError");
  }
  return stream;
}
