import {
  AIRecommendations,
  HistogramData,
  ImageAnalysisResult,
  MeasuredAnalysis,
  MelaninSpectrum,
  MetricResult,
  PhotoMetadata,
  SkinProtectionConstraints,
  SkinToneAnalysis
} from '../types/models';

/**
 * Browser / Mobile Deterministic Pixel Analysis & Melanin Skin-Tone Engine.
 * Mirrors the desktop engine using HTML5 Canvas ImageData with 100% offline local computation.
 */

function emptySkinResult(): SkinToneAnalysis {
  return {
    detected: false,
    skinPixelPercentage: 0,
    dominantSpectrum: 'none',
    detectedSpectra: [],
    meanLuminance: 0,
    meanHue: 0,
    meanSaturation: 0,
    skinHighlightClippingPct: 0,
    ashyRiskScore: 0,
    undertoneTendency: 'neutral',
    constraints: {
      maxSafeExposureEV: 2.5,
      minSafeExposureEV: -2.5,
      maxSafeClarity: 50,
      maxSafeSaturation: 50,
      maxSafeHighlights: 0,
      minSafeShadows: 0,
      recommendedVibranceBias: 1.0,
      tempCorrectionDamping: 1.0,
      ashyUndertoneProtection: false
    }
  };
}

function calculateSkinConstraints(
  spectrum: MelaninSpectrum,
  clipPct: number,
  ashyScore: number
): SkinProtectionConstraints {
  let maxSafeExposureEV = 1.2;
  const minSafeExposureEV = -1.5;
  let maxSafeClarity = 12;
  let maxSafeSaturation = 15;
  let maxSafeHighlights = -10;
  let minSafeShadows = 5;
  const recommendedVibranceBias = 2.5;
  let tempCorrectionDamping = 0.65;
  const ashyUndertoneProtection = ashyScore > 20;

  if (spectrum === 'deep' || spectrum === 'dark') {
    minSafeShadows = 15;
    maxSafeClarity = 8;
    maxSafeExposureEV = clipPct > 0.5 ? 0.6 : 1.4;
    maxSafeSaturation = 10;
    tempCorrectionDamping = 0.5;
  } else if (spectrum === 'light') {
    maxSafeExposureEV = clipPct > 1.0 ? 0.4 : 1.0;
    maxSafeHighlights = -20;
  }

  return {
    maxSafeExposureEV,
    minSafeExposureEV,
    maxSafeClarity,
    maxSafeSaturation,
    maxSafeHighlights,
    minSafeShadows,
    recommendedVibranceBias,
    tempCorrectionDamping,
    ashyUndertoneProtection
  };
}

function analyzeSkinTone(rgbaData: Uint8ClampedArray, width: number, height: number): SkinToneAnalysis {
  const totalPixels = width * height;
  if (totalPixels === 0) return emptySkinResult();

  let skinPixelCount = 0;
  let skinSumL = 0;
  let skinSumH = 0;
  let skinSumS = 0;
  let skinClippedHighlights = 0;
  let ashyPixels = 0;
  let sampledPixels = 0;

  const spectrumCounts: Record<MelaninSpectrum, number> = {
    deep: 0,
    dark: 0,
    medium: 0,
    olive: 0,
    warm: 0,
    light: 0
  };

  const step = 2;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      sampledPixels++;

      const r = rgbaData[i];
      const g = rgbaData[i + 1];
      const b = rgbaData[i + 2];

      if (r <= g || r <= b) continue;

      const Y = 0.299 * r + 0.587 * g + 0.114 * b;
      const Cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const Cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      if (!(Cb >= 77 && Cb <= 133 && Cr >= 130 && Cr <= 178)) continue;

      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const delta = max - min;
      let hue = 0;
      if (delta > 0) {
        if (max === r) hue = 60 * (((g - b) / delta) % 6);
        else if (max === g) hue = 60 * ((b - r) / delta + 2);
        else hue = 60 * ((r - g) / delta + 4);
        if (hue < 0) hue += 360;
      }
      const sat = max > 0 ? delta / max : 0;

      if (hue > 52 && hue < 345) continue;
      if (sat < 0.12 && Y < 220) continue;

      skinPixelCount++;
      skinSumL += Y;
      skinSumH += hue >= 345 ? hue - 360 : hue;
      skinSumS += sat;

      if (r >= 250 && g >= 245) skinClippedHighlights++;
      if (Y < 140 && (g - b) < 10 && b > 25) ashyPixels++;

      if (Y < 65) spectrumCounts.deep++;
      else if (Y < 105) spectrumCounts.dark++;
      else if (Y < 145) {
        if (Cr - Cb < 20) spectrumCounts.olive++;
        else spectrumCounts.medium++;
      } else if (Y < 180) spectrumCounts.warm++;
      else spectrumCounts.light++;
    }
  }

  const skinPct = Number(((skinPixelCount / Math.max(1, sampledPixels)) * 100).toFixed(2));
  const detected = skinPct >= 2.5;
  if (!detected || skinPixelCount === 0) return emptySkinResult();

  const meanL = Number((skinSumL / skinPixelCount).toFixed(1));
  let meanH = skinSumH / skinPixelCount;
  if (meanH < 0) meanH += 360;
  meanH = Number(meanH.toFixed(1));
  const meanS = Number((skinSumS / skinPixelCount).toFixed(3));
  const skinHighlightClippingPct = Number(((skinClippedHighlights / skinPixelCount) * 100).toFixed(2));
  const ashyRiskScore = Math.min(100, Math.round((ashyPixels / skinPixelCount) * 150));

  let dominantSpectrum: MelaninSpectrum = 'medium';
  let maxCount = -1;
  const detectedSpectra: MelaninSpectrum[] = [];
  for (const [spectrum, count] of Object.entries(spectrumCounts)) {
    if (count > 0) detectedSpectra.push(spectrum as MelaninSpectrum);
    if (count > maxCount) {
      maxCount = count;
      dominantSpectrum = spectrum as MelaninSpectrum;
    }
  }

  let undertone: 'neutral' | 'warm' | 'cool-ashy' | 'golden' | 'red' = 'neutral';
  if (ashyRiskScore > 25) undertone = 'cool-ashy';
  else if (meanH > 28) undertone = 'golden';
  else if (meanH < 14) undertone = 'red';
  else if (meanH >= 14 && meanH <= 28) undertone = 'warm';

  return {
    detected: true,
    skinPixelPercentage: skinPct,
    dominantSpectrum,
    detectedSpectra,
    meanLuminance: meanL,
    meanHue: meanH,
    meanSaturation: meanS,
    skinHighlightClippingPct,
    ashyRiskScore,
    undertoneTendency: undertone,
    constraints: calculateSkinConstraints(dominantSpectrum, skinHighlightClippingPct, ashyRiskScore)
  };
}

function generateRecommendations(
  m: MeasuredAnalysis,
  skin: SkinToneAnalysis
): AIRecommendations {
  const TARGET_MID_GRAY = 118;
  const skinProtected = skin.detected;

  // 1. Exposure
  let evDelta = 0;
  let expConfidence = 0.9;
  const expWarnings: string[] = [];
  if (skinProtected) {
    let targetSkinL = 130;
    if (skin.dominantSpectrum === 'deep') targetSkinL = 80;
    else if (skin.dominantSpectrum === 'dark') targetSkinL = 100;
    else if (skin.dominantSpectrum === 'warm') targetSkinL = 150;
    else if (skin.dominantSpectrum === 'light') targetSkinL = 170;

    const skinDelta = Math.log2(targetSkinL / Math.max(15, skin.meanLuminance));
    const globalDelta = Math.log2(TARGET_MID_GRAY / Math.max(12, m.p50));
    evDelta = 0.65 * skinDelta + 0.35 * globalDelta;
    evDelta = Math.max(skin.constraints.minSafeExposureEV, Math.min(skin.constraints.maxSafeExposureEV, evDelta));
    if (skin.skinHighlightClippingPct > 0.5) {
      expConfidence -= 0.15;
      expWarnings.push(`Skin highlight clipping detected (${skin.skinHighlightClippingPct}%); exposure increase throttled.`);
    }
  } else {
    evDelta = Math.max(-2.5, Math.min(2.5, Math.log2(TARGET_MID_GRAY / Math.max(12, m.p50))));
  }
  const clampedEV = Number(evDelta.toFixed(2));
  const exposure: MetricResult = {
    value: clampedEV,
    confidence: Number(expConfidence.toFixed(2)),
    reason: skinProtected
      ? `Anchored to ${skin.dominantSpectrum} melanin subject (${skin.meanLuminance} lum) with ${skin.skinPixelPercentage}% frame presence.`
      : `Median luminance (${m.p50}) calibrated against 18% mid-gray target (118).`,
    warnings: expWarnings
  };

  // 2. Contrast
  let contrastVal = 0;
  let contrastReason = 'Tonal contrast distribution is well-balanced.';
  if (skinProtected) {
    if (m.contrastRatio > 10.0) {
      contrastVal = -Math.min(18, Math.round((m.contrastRatio - 10.0) * 3));
      contrastReason = `Gentle contrast softening applied to protect smooth ${skin.dominantSpectrum} skin transitions.`;
    } else if (m.contrastRatio < 3.5) {
      contrastVal = Math.min(15, Math.round((3.5 - m.contrastRatio) * 6));
      contrastReason = `Low contrast scene (${m.contrastRatio}:1). Modest contrast boost applied while protecting skin locus.`;
    }
  } else {
    if (m.contrastRatio < 4.0) contrastVal = Math.round((4.0 - m.contrastRatio) * 8);
    else if (m.contrastRatio > 14.0) contrastVal = -Math.round(Math.min(25, (m.contrastRatio - 14.0) * 4));
  }
  const contrast: MetricResult = { value: contrastVal, confidence: 0.88, reason: contrastReason, warnings: [] };

  // 3. Highlights & Shadows
  let hlVal = 0;
  let hlReason = 'Highlight distribution is within normal dynamic boundaries.';
  if (m.p99 > 240 || m.highlightClippingPct > 0.5) {
    hlVal = -Math.min(60, Math.round(m.highlightClippingPct * 8 + (m.p99 - 240) * 2));
    hlReason = `Highlight density approaching clipping ceiling (p99: ${m.p99}). Pulling back to recover detail.`;
  }
  if (skinProtected && skin.skinHighlightClippingPct > 0.3) {
    hlVal = Math.min(hlVal, -25);
    hlReason = `Recovering skin specular highlight clipping (${skin.skinHighlightClippingPct}%) on ${skin.dominantSpectrum} tone.`;
  }
  const highlights: MetricResult = { value: hlVal, confidence: 0.86, reason: hlReason, warnings: [] };

  let shVal = 0;
  let shReason = 'Shadow distribution maintains clean tonal separation.';
  if (m.p5 < 25 || m.shadowClippingPct > 1.0) {
    shVal = Math.min(50, Math.round((25 - m.p5) * 1.5 + m.shadowClippingPct * 4));
    shReason = `Dense shadows detected (p5: ${m.p5}). Opening shadows to restore detail.`;
  }
  if (skinProtected && (skin.dominantSpectrum === 'deep' || skin.dominantSpectrum === 'dark')) {
    shVal = Math.max(shVal, skin.constraints.minSafeShadows);
    shReason = `Lifting shadows to reveal rich melanin undertones in ${skin.dominantSpectrum} skin without muddiness.`;
  }
  const shadows: MetricResult = {
    value: shVal,
    confidence: 0.85,
    reason: shReason,
    warnings: m.noiseScore > 35 ? ['Elevated shadow noise present; shadow recovery dampened.'] : []
  };

  // 4. Whites & Blacks
  let whVal = 0;
  if (m.p99 < 225) whVal = Math.min(25, Math.round((235 - m.p99) * 0.7));
  else if (m.p99 > 250) whVal = -15;
  const whites: MetricResult = { value: whVal, confidence: 0.8, reason: 'Anchors upper dynamic limit safely.', warnings: [] };

  let blVal = 0;
  if (m.p1 > 15) blVal = -Math.min(20, Math.round((m.p1 - 10) * 0.7));
  else if (m.p1 < 3) blVal = 10;
  const blacks: MetricResult = { value: blVal, confidence: 0.8, reason: 'Sets clean black point without crushing shadows.', warnings: [] };

  // 5. Temp & Tint
  const tempDiffK = m.estimatedColorTempK - 5500;
  let recTemp = 0;
  let tempReason = 'Natural color balance observed across spectrum.';
  if (Math.abs(tempDiffK) > 400) {
    recTemp = Math.max(-40, Math.min(40, -Math.round(tempDiffK / 120)));
    tempReason = tempDiffK < 0
      ? `Warm color cast (~${m.estimatedColorTempK}K). Balancing temperature.`
      : `Cool blue cast (~${m.estimatedColorTempK}K). Warming color temperature.`;
  }
  if (skinProtected) {
    recTemp = Math.round(recTemp * skin.constraints.tempCorrectionDamping);
    if (skin.ashyRiskScore > 20 && recTemp <= 0) {
      recTemp = Math.min(14, Math.round(skin.ashyRiskScore / 5));
      tempReason = `Counteracting cool/ashy undertones in ${skin.dominantSpectrum} skin with targeted warmth.`;
    }
  }
  const temperature: MetricResult = { value: recTemp, confidence: 0.84, reason: tempReason, warnings: [] };

  let recTint = Math.abs(m.estimatedTint) > 5 ? -Math.round(m.estimatedTint * 0.6) : 0;
  let tintReason = 'Balances green/magenta chromaticity curve.';
  if (skinProtected && (skin.undertoneTendency === 'cool-ashy' || m.estimatedTint > 3)) {
    recTint = Math.max(recTint, 4);
    tintReason = 'Applying subtle tint balance to prevent greenish-ash cast on skin.';
  }
  const tint: MetricResult = { value: recTint, confidence: 0.8, reason: tintReason, warnings: [] };

  // 6. Vibrance & Saturation
  let recVib = 0;
  let recSat = 0;
  if (skinProtected) {
    if (m.meanSaturation < 0.28) recVib = Math.min(22, Math.round((0.28 - m.meanSaturation) * 80));
  } else {
    if (m.meanSaturation < 0.22) recVib = Math.min(25, Math.round((0.25 - m.meanSaturation) * 100));
    else if (m.meanSaturation > 0.65) recSat = -Math.min(20, Math.round((m.meanSaturation - 0.6) * 80));
  }
  const vibrance: MetricResult = {
    value: recVib,
    confidence: 0.88,
    reason: skinProtected
      ? `Selective vibrance boost while protecting ${skin.dominantSpectrum} skin saturation.`
      : 'Enriches muted tones safely.',
    warnings: []
  };
  const saturation: MetricResult = {
    value: recSat,
    confidence: skinProtected ? 0.95 : 0.85,
    reason: skinProtected ? 'Global saturation locked at baseline for natural skin safety.' : 'Balances global saturation.',
    warnings: []
  };

  // 7. Clarity, Texture, Dehaze, Sharpening, NR
  const clarity: MetricResult = {
    value: skinProtected ? 0 : (m.clarityEstimate < 35 ? Math.min(20, Math.round(35 - m.clarityEstimate)) : 0),
    confidence: 0.85,
    reason: skinProtected ? 'Clarity capped to preserve smooth skin texture.' : 'Enhances midtone definition.',
    warnings: []
  };

  const texture: MetricResult = {
    value: skinProtected
      ? Math.min(8, Math.round((40 - Math.min(40, m.clarityEstimate)) * 0.3))
      : (m.clarityEstimate < 35 ? Math.min(15, Math.round((35 - m.clarityEstimate) * 0.7)) : 0),
    confidence: 0.82,
    reason: skinProtected ? 'Subtle detail boost for eyes and hair while keeping skin soft.' : 'Preserves fine surface detail.',
    warnings: []
  };

  const dehaze: MetricResult = {
    value: m.p5 > 35 && m.contrastRatio < 5.0 ? Math.min(skinProtected ? 10 : 25, Math.round((m.p5 - 25) * 0.8)) : 0,
    confidence: 0.78,
    reason: 'Dark-channel atmospheric haze compensation.',
    warnings: []
  };

  let sharpVal = 15;
  if (m.sharpnessScore < 30) sharpVal = Math.min(40, Math.round(15 + (30 - m.sharpnessScore) * 1.1));
  else if (m.sharpnessScore > 75) sharpVal = 8;
  if (skinProtected && sharpVal > 25) sharpVal = 22;
  const sharpening: MetricResult = {
    value: sharpVal,
    confidence: 0.85,
    reason: skinProtected ? 'Optical sharpening bounded for smooth portrait skin.' : 'Calibrated edge sharpening.',
    warnings: []
  };

  let nrVal = m.noiseScore > 20 ? Math.min(50, Math.round((m.noiseScore - 15) * 1.4)) : 0;
  if (skinProtected && skin.dominantSpectrum === 'deep' && nrVal < 10) nrVal = 12;
  const noiseReduction: MetricResult = {
    value: nrVal,
    confidence: 0.84,
    reason: skinProtected && skin.dominantSpectrum === 'deep'
      ? 'Preventative chroma smoothing for rich melanin shadow gradients.'
      : 'Sensor noise compensation.',
    warnings: []
  };

  return {
    exposure,
    contrast,
    highlights,
    shadows,
    whites,
    blacks,
    temperature,
    tint,
    vibrance,
    saturation,
    clarity,
    texture,
    sharpening,
    noiseReduction,
    dehaze
  };
}

export async function loadBlobToImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to decode image file on device.'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function analyzeBlobDeterministic(
  photoId: string,
  blob: Blob,
  _metadata?: PhotoMetadata | null
): Promise<ImageAnalysisResult> {
  const img = await loadBlobToImage(blob);
  const maxSide = 768;
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable on this device.');

  ctx.drawImage(img, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const pixelCount = width * height;

  const rawHistR = new Uint32Array(256);
  const rawHistG = new Uint32Array(256);
  const rawHistB = new Uint32Array(256);
  const rawHistL = new Uint32Array(256);

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumL = 0;
  let sumSqL = 0;
  let highlightClippedPixels = 0;
  let shadowClippedPixels = 0;
  let sumSat = 0;
  let maxSat = 0;
  const lumPlane = new Float32Array(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const offset = i * 4;
    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];

    const lumClamped = Math.min(255, Math.max(0, Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)));
    lumPlane[i] = lumClamped;

    rawHistR[r]++;
    rawHistG[g]++;
    rawHistB[b]++;
    rawHistL[lumClamped]++;

    sumR += r;
    sumG += g;
    sumB += b;
    sumL += lumClamped;
    sumSqL += lumClamped * lumClamped;

    if (r >= 254 && g >= 254 && b >= 254) highlightClippedPixels++;
    if (r <= 2 && g <= 2 && b <= 2) shadowClippedPixels++;

    const maxRGB = Math.max(r, g, b);
    const minRGB = Math.min(r, g, b);
    const sat = maxRGB > 0 ? (maxRGB - minRGB) / maxRGB : 0;
    sumSat += sat;
    if (sat > maxSat) maxSat = sat;
  }

  const meanR = sumR / pixelCount;
  const meanG = sumG / pixelCount;
  const meanB = sumB / pixelCount;
  const meanL = sumL / pixelCount;
  const stdDevL = Math.sqrt(Math.max(0, sumSqL / pixelCount - meanL * meanL));

  const getPercentile = (p: number): number => {
    const targetCount = Math.floor(pixelCount * (p / 100));
    let accumulated = 0;
    for (let bin = 0; bin < 256; bin++) {
      accumulated += rawHistL[bin];
      if (accumulated >= targetCount) return bin;
    }
    return 255;
  };

  const p1 = getPercentile(1);
  const p5 = getPercentile(5);
  const p25 = getPercentile(25);
  const p50 = getPercentile(50);
  const p75 = getPercentile(75);
  const p95 = getPercentile(95);
  const p99 = getPercentile(99);

  const dynamicRangeEV = Number(Math.log2(Math.max(1, p99) / Math.max(1, p1)).toFixed(2));
  const contrastRatio = Number((p95 / Math.max(1, p5)).toFixed(2));
  const highlightClippingPct = Number(((highlightClippedPixels / pixelCount) * 100).toFixed(2));
  const shadowClippingPct = Number(((shadowClippedPixels / pixelCount) * 100).toFixed(2));
  const meanSaturation = Number((sumSat / pixelCount).toFixed(3));

  const rbRatio = meanB > 0 ? meanR / meanB : 1.0;
  const estimatedColorTempK = Math.round(5500 / Math.max(0.2, rbRatio));
  const expectedGreen = (meanR + meanB) / 2;
  const estimatedTint = Number((((meanG - expectedGreen) / 128) * 100).toFixed(1));

  // Sharpness (Laplacian variance)
  let lapSum = 0;
  let lapSqSum = 0;
  let lapPoints = 0;
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      const idx = y * width + x;
      const lap = Math.abs(
        4 * lumPlane[idx] - (lumPlane[idx - width] + lumPlane[idx + width] + lumPlane[idx - 1] + lumPlane[idx + 1])
      );
      lapSum += lap;
      lapSqSum += lap * lap;
      lapPoints++;
    }
  }
  const lapMean = lapPoints > 0 ? lapSum / lapPoints : 0;
  const lapVariance = lapPoints > 0 ? lapSqSum / lapPoints - lapMean * lapMean : 0;
  const sharpnessScore = Math.min(100, Math.round(Math.sqrt(Math.max(0, lapVariance)) * 3.5));

  // Noise score
  const patchSize = 16;
  const patchVariances: number[] = [];
  for (let py = 0; py < height - patchSize; py += patchSize * 2) {
    for (let px = 0; px < width - patchSize; px += patchSize * 2) {
      let pSum = 0;
      let pSqSum = 0;
      for (let dy = 0; dy < patchSize; dy++) {
        for (let dx = 0; dx < patchSize; dx++) {
          const val = lumPlane[(py + dy) * width + (px + dx)];
          pSum += val;
          pSqSum += val * val;
        }
      }
      const n = patchSize * patchSize;
      const pMean = pSum / n;
      patchVariances.push(Math.max(0, pSqSum / n - pMean * pMean));
    }
  }
  patchVariances.sort((a, b) => a - b);
  const lowCount = Math.max(1, Math.floor(patchVariances.length * 0.25));
  const noiseEstimate = patchVariances[Math.floor(lowCount / 2)] || 0;
  const noiseScore = Math.min(100, Math.round(Math.sqrt(noiseEstimate) * 4));

  const clarityEstimate = Math.min(100, Math.round((stdDevL / 64) * 50));
  const dehazeEstimate = Math.min(100, Math.max(0, Math.round((p5 / 50) * 100)));

  const hist64R = new Array<number>(64).fill(0);
  const hist64G = new Array<number>(64).fill(0);
  const hist64B = new Array<number>(64).fill(0);
  const hist64L = new Array<number>(64).fill(0);
  let maxBinVal = 0;
  for (let bin = 0; bin < 256; bin++) {
    const idx64 = Math.floor(bin / 4);
    hist64R[idx64] += rawHistR[bin];
    hist64G[idx64] += rawHistG[bin];
    hist64B[idx64] += rawHistB[bin];
    hist64L[idx64] += rawHistL[bin];
    maxBinVal = Math.max(maxBinVal, hist64R[idx64], hist64G[idx64], hist64B[idx64], hist64L[idx64]);
  }
  const norm = (arr: number[]) => arr.map(v => (maxBinVal > 0 ? Math.round((v / maxBinVal) * 100) : 0));

  const histogram: HistogramData = {
    r: norm(hist64R),
    g: norm(hist64G),
    b: norm(hist64B),
    l: norm(hist64L)
  };

  const measured: MeasuredAnalysis = {
    luminanceMedian: p50,
    luminanceMean: Number(meanL.toFixed(1)),
    luminanceStdDev: Number(stdDevL.toFixed(1)),
    highlightClippingPct,
    shadowClippingPct,
    dynamicRangeEV,
    contrastRatio,
    p1,
    p5,
    p25,
    p50,
    p75,
    p95,
    p99,
    estimatedColorTempK,
    estimatedTint,
    redMean: Number(meanR.toFixed(1)),
    greenMean: Number(meanG.toFixed(1)),
    blueMean: Number(meanB.toFixed(1)),
    meanSaturation,
    maxSaturation: Number(maxSat.toFixed(3)),
    sharpnessScore,
    noiseScore,
    clarityEstimate,
    dehazeEstimate,
    histogram
  };

  const skin = analyzeSkinTone(data, width, height);
  const recommendations = generateRecommendations(measured, skin);

  const warnings: string[] = [];
  if (skin.detected) {
    warnings.push(...(recommendations.exposure.warnings || []));
    warnings.push(...(recommendations.shadows.warnings || []));
    if (skin.ashyRiskScore > 20) {
      warnings.push(`Cool/ashy risk (${skin.ashyRiskScore}/100) detected in ${skin.dominantSpectrum} skin tones; protected warmth enabled.`);
    }
  }

  return {
    photoId,
    version: '1.0.1-mobile-deterministic',
    analyzedAt: Date.now(),
    measured,
    skin,
    recommendations,
    warnings
  };
}
