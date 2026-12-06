import exifReader from 'exif-reader';
import { EditParameters, PhotoMetadata } from '../types/models';
import { loadBlobToImage } from './mobileAnalysisEngine';

/**
 * Browser / Mobile Image Processing & Non-Destructive Render Engine.
 * Uses HTML5 Canvas for 100% offline resizing, thumbnailing, EXIF extraction,
 * and pixel-accurate graded export.
 */

export async function generateDerivativeSizes(blob: Blob): Promise<{
  width: number;
  height: number;
  thumbnailDataUrl: string;
  previewBlob: Blob;
}> {
  const img = await loadBlobToImage(blob);
  const origW = img.naturalWidth || 1;
  const origH = img.naturalHeight || 1;

  // 1. Thumbnail (max 360px)
  const thumbScale = Math.min(1, 360 / Math.max(origW, origH));
  const thumbW = Math.max(1, Math.round(origW * thumbScale));
  const thumbH = Math.max(1, Math.round(origH * thumbScale));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = thumbW;
  thumbCanvas.height = thumbH;
  const thumbCtx = thumbCanvas.getContext('2d');
  if (!thumbCtx) throw new Error('Unable to initialize thumbnail canvas');
  thumbCtx.drawImage(img, 0, 0, thumbW, thumbH);
  const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.82);

  // 2. Preview (max 1600px)
  const prevScale = Math.min(1, 1600 / Math.max(origW, origH));
  const prevW = Math.max(1, Math.round(origW * prevScale));
  const prevH = Math.max(1, Math.round(origH * prevScale));
  const prevCanvas = document.createElement('canvas');
  prevCanvas.width = prevW;
  prevCanvas.height = prevH;
  const prevCtx = prevCanvas.getContext('2d');
  if (!prevCtx) throw new Error('Unable to initialize preview canvas');
  prevCtx.drawImage(img, 0, 0, prevW, prevH);

  const previewBlob = await new Promise<Blob>((resolve) => {
    prevCanvas.toBlob((b) => resolve(b || blob), 'image/jpeg', 0.9);
  });

  return {
    width: origW,
    height: origH,
    thumbnailDataUrl,
    previewBlob
  };
}

/**
 * Extracts EXIF APP1 block from JPEG ArrayBuffer cleanly in browser.
 */
export async function extractBrowserExif(photoId: string, blob: Blob): Promise<PhotoMetadata> {
  const emptyMeta: PhotoMetadata = {
    photo_id: photoId,
    camera_make: null,
    camera_model: null,
    lens_model: null,
    focal_length: null,
    iso: null,
    aperture: null,
    shutter_speed: null,
    exposure_bias: null,
    white_balance: null,
    color_space: 'sRGB',
    date_taken: null,
    raw_exif_json: null
  };

  try {
    // Only scan first 128KB for JPEG APP1 EXIF segment
    const headSlice = blob.slice(0, 131072);
    const buffer = await headSlice.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      return emptyMeta;
    }

    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS

      const segLength = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (marker === 0xe1 && segLength > 8) {
        // Check "Exif\0\0"
        const header = String.fromCharCode(
          bytes[offset + 4],
          bytes[offset + 5],
          bytes[offset + 6],
          bytes[offset + 7]
        );
        if (header === 'Exif') {
          const tiffStart = offset + 10;
          const exifBytes = bytes.slice(tiffStart, offset + 2 + segLength);
          const parsed = exifReader(exifBytes as unknown as Buffer) as Record<string, any>;
          const imgInfo = parsed?.Image || {};
          const photoInfo = parsed?.Photo || {};

          const exposureTime = photoInfo.ExposureTime;
          let shutter: string | null = null;
          if (typeof exposureTime === 'number' && exposureTime > 0) {
            shutter = exposureTime < 1 ? `1/${Math.round(1 / exposureTime)}s` : `${exposureTime}s`;
          }

          return {
            photo_id: photoId,
            camera_make: imgInfo.Make ? String(imgInfo.Make).trim() : null,
            camera_model: imgInfo.Model ? String(imgInfo.Model).trim() : null,
            lens_model: photoInfo.LensModel ? String(photoInfo.LensModel).trim() : null,
            focal_length: typeof photoInfo.FocalLength === 'number' ? photoInfo.FocalLength : null,
            iso: typeof photoInfo.ISOSpeedRatings === 'number'
              ? photoInfo.ISOSpeedRatings
              : Array.isArray(photoInfo.ISOSpeedRatings)
              ? Number(photoInfo.ISOSpeedRatings[0])
              : null,
            aperture: typeof photoInfo.FNumber === 'number' ? photoInfo.FNumber : null,
            shutter_speed: shutter,
            exposure_bias: typeof photoInfo.ExposureBiasValue === 'number' ? photoInfo.ExposureBiasValue : null,
            white_balance: photoInfo.WhiteBalance !== undefined ? String(photoInfo.WhiteBalance) : null,
            color_space: 'sRGB',
            date_taken: photoInfo.DateTimeOriginal instanceof Date ? photoInfo.DateTimeOriginal.getTime() : null,
            raw_exif_json: JSON.stringify({ make: imgInfo.Make, model: imgInfo.Model })
          };
        }
      }
      offset += 2 + segLength;
    }
  } catch {
    // Ignore malformed EXIF cleanly
  }

  return emptyMeta;
}

/**
 * Renders non-destructive EditParameters onto an HTML5 Canvas and outputs a graded Blob.
 */
export async function renderGradedBlob(
  sourceBlob: Blob,
  edits: EditParameters | null,
  options: {
    format?: 'jpeg' | 'png' | 'webp';
    quality?: number;
    maxDimension?: number;
  }
): Promise<Blob> {
  const img = await loadBlobToImage(sourceBlob);
  let targetW = img.naturalWidth || 1;
  let targetH = img.naturalHeight || 1;

  if (options.maxDimension && Math.max(targetW, targetH) > options.maxDimension) {
    const scale = options.maxDimension / Math.max(targetW, targetH);
    targetW = Math.max(1, Math.round(targetW * scale));
    targetH = Math.max(1, Math.round(targetH * scale));
  }

  const rotateDeg = ((edits?.rotate || 0) % 360 + 360) % 360;
  const swapAxes = rotateDeg === 90 || rotateDeg === 270;
  const canvasW = swapAxes ? targetH : targetW;
  const canvasH = swapAxes ? targetW : targetH;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable for export');

  // Apply transform (rotate & flip)
  ctx.save();
  ctx.translate(canvasW / 2, canvasH / 2);
  if (rotateDeg !== 0) {
    ctx.rotate((rotateDeg * Math.PI) / 180);
  }
  const scaleX = edits?.flip_h === 1 ? -1 : 1;
  const scaleY = edits?.flip_v === 1 ? -1 : 1;
  if (scaleX !== 1 || scaleY !== 1) {
    ctx.scale(scaleX, scaleY);
  }
  ctx.drawImage(img, -targetW / 2, -targetH / 2, targetW, targetH);
  ctx.restore();

  // Apply pixel-level non-destructive grading
  if (edits) {
    const imgData = ctx.getImageData(0, 0, canvasW, canvasH);
    const d = imgData.data;

    const expMult = Math.pow(2, edits.exposure || 0);
    const contrastScale = Math.max(0.2, 1 + (edits.contrast || 0) / 100 + (edits.clarity || 0) * 0.0015 + (edits.dehaze || 0) * 0.002);
    const shadowShift = (edits.shadows || 0) * 0.4;
    const highlightShift = (edits.highlights || 0) * 0.4;
    const whiteShift = (edits.whites || 0) * 0.35;
    const blackShift = (edits.blacks || 0) * 0.35;
    const tempShift = (edits.temperature || 0) * 0.7;
    const tintShift = (edits.tint || 0) * 0.5;
    const satMult = Math.max(0, 1 + (edits.saturation || 0) / 100);
    const vibAmt = (edits.vibrance || 0) / 100;
    const vignette = edits.vignette || 0;

    const halfW = canvasW / 2;
    const halfH = canvasH / 2;
    const maxDistSq = halfW * halfW + halfH * halfH;

    for (let y = 0; y < canvasH; y++) {
      for (let x = 0; x < canvasW; x++) {
        const idx = (y * canvasW + x) * 4;
        let r = d[idx] * expMult;
        let g = d[idx + 1] * expMult;
        let b = d[idx + 2] * expMult;

        // Luminance-targeted tonal recovery
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (lum < 110 && shadowShift !== 0) {
          const w = (110 - lum) / 110;
          r += shadowShift * w;
          g += shadowShift * w;
          b += shadowShift * w;
        }
        if (lum > 145 && highlightShift !== 0) {
          const w = (lum - 145) / 110;
          r += highlightShift * w;
          g += highlightShift * w;
          b += highlightShift * w;
        }
        if (lum > 205 && whiteShift !== 0) {
          const w = (lum - 205) / 50;
          r += whiteShift * w;
          g += whiteShift * w;
          b += whiteShift * w;
        }
        if (lum < 50 && blackShift !== 0) {
          const w = (50 - lum) / 50;
          r += blackShift * w;
          g += blackShift * w;
          b += blackShift * w;
        }

        // Contrast around 128
        if (contrastScale !== 1) {
          r = (r - 128) * contrastScale + 128;
          g = (g - 128) * contrastScale + 128;
          b = (b - 128) * contrastScale + 128;
        }

        // White balance (temperature & tint)
        if (tempShift !== 0) {
          r += tempShift;
          b -= tempShift;
        }
        if (tintShift !== 0) {
          g -= tintShift * 0.7;
          r += tintShift * 0.35;
          b += tintShift * 0.35;
        }

        // Saturation & Vibrance (skin-aware attenuation when warm/skin-toned)
        if (satMult !== 1 || vibAmt !== 0) {
          const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const mx = Math.max(r, g, b);
          const mn = Math.min(r, g, b);
          const curSat = mx > 0 ? (mx - mn) / mx : 0;
          // Vibrance boosts low-saturation pixels more than already-saturated pixels
          const effVib = vibAmt * (1 - curSat * 0.65);
          const totalSatMult = Math.max(0, satMult + effVib);
          r = gray + (r - gray) * totalSatMult;
          g = gray + (g - gray) * totalSatMult;
          b = gray + (b - gray) * totalSatMult;
        }

        // Radial vignette
        if (vignette !== 0) {
          const dx = x - halfW;
          const dy = y - halfH;
          const distRatio = Math.sqrt((dx * dx + dy * dy) / maxDistSq);
          const vigFactor = Math.max(0, distRatio - 0.35) / 0.65;
          if (vigFactor > 0) {
            const delta = (vignette / 100) * 160 * vigFactor * vigFactor;
            r += delta;
            g += delta;
            b += delta;
          }
        }

        d[idx] = r < 0 ? 0 : r > 255 ? 255 : r;
        d[idx + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
        d[idx + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      }
    }

    ctx.putImageData(imgData, 0, 0);
  }

  const format = options.format || 'jpeg';
  const mime =
    format === 'png'
      ? 'image/png'
      : format === 'webp'
      ? 'image/webp'
      : 'image/jpeg';
  const quality = Math.max(0.1, Math.min(1.0, (options.quality ?? 90) / 100));

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to encode exported photo'));
      },
      mime,
      quality
    );
  });
}

/**
 * Generates 4 synthetic melanin-rich studio sample portraits for instant offline testing on mobile.
 */
export async function generateMobileSampleBlobs(): Promise<Array<{ name: string; blob: Blob }>> {
  const specs = [
    {
      name: 'Studio_Melanin_Portrait_01.jpg',
      bgTop: '#1c1816',
      bgBot: '#0e0c0b',
      skinCore: '#7a472c',
      skinShadow: '#422214',
      skinSpec: '#b57b58',
      accent: '#e2a439'
    },
    {
      name: 'Golden_Hour_Editorial_02.jpg',
      bgTop: '#332215',
      bgBot: '#140d08',
      skinCore: '#8f5534',
      skinShadow: '#542d18',
      skinSpec: '#d29368',
      accent: '#f59e0b'
    },
    {
      name: 'Cool_Shade_Wedding_03.jpg',
      bgTop: '#1b222c',
      bgBot: '#0f131a',
      skinCore: '#5c3728',
      skinShadow: '#331c14',
      skinSpec: '#8c5e4c',
      accent: '#3b82f6'
    },
    {
      name: 'High_Key_Beauty_04.jpg',
      bgTop: '#2c2927',
      bgBot: '#181615',
      skinCore: '#a66d48',
      skinShadow: '#6e4228',
      skinSpec: '#deb08e',
      accent: '#f43f5e'
    }
  ];

  const results: Array<{ name: string; blob: Blob }> = [];

  for (const s of specs) {
    const w = 900;
    const h = 1120;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    // Studio backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, s.bgTop);
    bgGrad.addColorStop(1, s.bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle rim light halo
    const rimGrad = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.42, 460);
    rimGrad.addColorStop(0, `${s.accent}33`);
    rimGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = rimGrad;
    ctx.fillRect(0, 0, w, h);

    // Shoulders silhouette
    const shoulderGrad = ctx.createLinearGradient(w * 0.2, h * 0.65, w * 0.8, h);
    shoulderGrad.addColorStop(0, s.skinCore);
    shoulderGrad.addColorStop(1, s.skinShadow);
    ctx.fillStyle = shoulderGrad;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.96, 330, 260, 0, Math.PI, 0, false);
    ctx.fill();

    // Neck
    ctx.fillStyle = s.skinShadow;
    ctx.fillRect(w * 0.42, h * 0.55, w * 0.16, 220);

    // Portrait oval with key light & specular cheek gradient
    const faceGrad = ctx.createRadialGradient(w * 0.43, h * 0.36, 20, w * 0.5, h * 0.41, 230);
    faceGrad.addColorStop(0, s.skinSpec);
    faceGrad.addColorStop(0.5, s.skinCore);
    faceGrad.addColorStop(1, s.skinShadow);
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.4, 175, 225, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle studio watermark pill at bottom
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(36, h - 78, 360, 42);
    ctx.fillStyle = '#f1f3f7';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('AFRO VISION STUDIO SAMPLE', 54, h - 51);

    const blob = await new Promise<Blob>((resolve) => {
      canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.92);
    });
    results.push({ name: s.name, blob });
  }

  return results;
}
