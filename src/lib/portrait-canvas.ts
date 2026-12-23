import type { kabirMouthMorph } from "./speech-motion";

type Point = readonly [number, number];

export function createPortraitCanvas(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const mouth = document.createElement("canvas");
  mouth.width = 256;
  mouth.height = 128;
  const layer = mouth.getContext("2d");
  if (!layer) return null;

  const mask = document.createElement("canvas");
  mask.width = mouth.width;
  mask.height = mouth.height;
  const maskContext = mask.getContext("2d");
  if (!maskContext) return null;
  // Match the WebGL feather so the speech tile merges into the portrait.
  for (const [top, height, scale] of [[0, 52, 48], [52, 76, 72]]) {
    maskContext.save();
    maskContext.beginPath();
    maskContext.rect(0, top, mask.width, height);
    maskContext.clip();
    maskContext.translate(128, 52);
    maskContext.scale(124, scale);
    const gradient = maskContext.createRadialGradient(0, 0, .72, 0, 0, 1);
    gradient.addColorStop(0, "#fff");
    gradient.addColorStop(1, "transparent");
    maskContext.fillStyle = gradient;
    maskContext.fillRect(-1, -1, 2, 2);
    maskContext.restore();
  }

  const eye = document.createElement("canvas");
  eye.width = 116;
  eye.height = 64;
  const eyelid = eye.getContext("2d");
  if (!eyelid) return null;
  const eyeMask = document.createElement("canvas");
  eyeMask.width = eye.width;
  eyeMask.height = eye.height;
  const eyeMaskContext = eyeMask.getContext("2d");
  if (!eyeMaskContext) return null;
  eyeMaskContext.translate(58, 32);
  eyeMaskContext.scale(58, 32);
  const eyeGradient = eyeMaskContext.createRadialGradient(0, 0, .68, 0, 0, 1);
  eyeGradient.addColorStop(0, "#fff");
  eyeGradient.addColorStop(1, "transparent");
  eyeMaskContext.fillStyle = eyeGradient;
  eyeMaskContext.fillRect(-1, -1, 2, 2);

  return ({
    photo, sheet, columns, frame, strength, mouthCenter, eyes, blink, yaw, pitch, roll, breath, morph,
  }: {
    photo: HTMLImageElement; sheet?: HTMLImageElement; columns: number; frame: number;
    strength: number; mouthCenter: Point; eyes: Point[]; blink: number;
    yaw: number; pitch: number; roll: number; breath: number;
    morph?: ReturnType<typeof kabirMouthMorph>;
  }) => {
    const w = canvas.width;
    const h = canvas.height;
    const { naturalWidth: iw, naturalHeight: ih } = photo;
    if (!iw || !ih) return;
    const scale = Math.max(w / iw, h / ih) * (1.045 + breath * .006);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w * (.5 + yaw * .12), h * (.5 + pitch * .12));
    ctx.rotate(roll);
    ctx.scale(scale, scale);
    ctx.translate(-iw * .5, -ih * .5);
    ctx.drawImage(photo, 0, 0);

    if (sheet && strength > 0) {
      layer.clearRect(0, 0, 256, 128);
      const tileX = frame % columns * 256;
      const tileY = Math.floor(frame / columns) * 128;
      if (morph && (Math.abs(morph.gap - morph.sourceGap) > .1 || Math.abs(morph.width - morph.sourceWidth) > .002)) {
        const seam = 61;
        for (let row = 0; row < 128; row += 2) {
          const y = row + 1 - seam;
          const side = y < 0 ? .27 : .73;
          const edge = morph.gap * side;
          const sourceEdge = morph.sourceGap * side;
          const outside = Math.max(0, Math.abs(y) - edge);
          const sampleY = Math.abs(y) < edge
            ? y * sourceEdge / edge
            : y + Math.sign(y) * (sourceEdge - edge) * Math.exp(-outside * outside / 420);
          const sample = Math.min(126, Math.max(0, seam + sampleY - 1));
          const scale = 1 + (morph.width / morph.sourceWidth - 1) * Math.exp(-y * y / 510);
          layer.drawImage(sheet, tileX, tileY + sample, 256, 2, 128 * (1 - scale), row, 256 * scale, 2);
        }
      } else {
        layer.drawImage(sheet, tileX, tileY, 256, 128, 0, 0, 256, 128);
      }
      layer.globalCompositeOperation = "destination-in";
      layer.drawImage(mask, 0, 0);
      layer.globalCompositeOperation = "source-over";
      ctx.globalAlpha = strength;
      ctx.drawImage(mouth, mouthCenter[0] - 128, mouthCenter[1] - 52);
      ctx.globalAlpha = 1;
    }
    if (blink > .02) {
      for (const [x, y] of eyes) {
        const left = x - 58;
        const top = y - 32;
        // Compress the visible eye vertically and stretch the eyelid over it.
        const topEdge = 20 + 11 * blink;
        const bottomEdge = 43 - 10 * blink;
        eyelid.clearRect(0, 0, 116, 64);
        eyelid.drawImage(photo, left, top, 116, 20, 0, 0, 116, topEdge);
        eyelid.drawImage(photo, left, top + 20, 116, 23, 0, topEdge, 116, bottomEdge - topEdge);
        eyelid.drawImage(photo, left, top + 43, 116, 21, 0, bottomEdge, 116, 64 - bottomEdge);
        eyelid.globalCompositeOperation = "destination-in";
        eyelid.drawImage(eyeMask, 0, 0);
        eyelid.globalCompositeOperation = "source-over";
        ctx.drawImage(eye, left, top);
      }
    }
  };
}
