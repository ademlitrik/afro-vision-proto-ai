import React from 'react';
import { EditParameters } from '../types/models';

export interface ComputedFilterStyle {
  filter: string;
  transform: string;
  vignetteStyle?: React.CSSProperties;
  tintOverlayColor?: string;
  tintOverlayOpacity?: number;
  secondaryTintColor?: string;
  secondaryTintOpacity?: number;
}

/**
 * Computes real-time CSS filter and transform styles from non-destructive EditParameters.
 * Enables zero-latency 60fps preview updates while dragging sliders on desktop and mobile.
 */
export function computePreviewFilterStyle(
  edits?: EditParameters | null,
  isBeforeMode: boolean = false
): ComputedFilterStyle {
  if (!edits || isBeforeMode) {
    return {
      filter: 'none',
      transform: 'none'
    };
  }

  // 1. Exposure & Light
  const exposureFactor = Math.pow(2, edits.exposure || 0);
  const shadowLift = (edits.shadows || 0) * 0.0028;
  const highlightPull = (edits.highlights || 0) * 0.0022;
  const whitesBoost = (edits.whites || 0) * 0.0022;
  const blacksPull = (edits.blacks || 0) * 0.0022;

  const totalBrightness = Math.max(
    0.1,
    Math.min(4.0, exposureFactor + shadowLift + highlightPull + whitesBoost + blacksPull)
  );

  // 2. Contrast, Clarity & Dehaze
  const contrastFactor = Math.max(0.2, Math.min(3.0, 1.0 + (edits.contrast || 0) / 100));
  const clarityBonus = (edits.clarity || 0) * 0.0018;
  const dehazeBonus = (edits.dehaze || 0) * 0.0022;
  const finalContrast = Math.max(0.2, contrastFactor + clarityBonus + dehazeBonus);

  // 3. Saturation & Vibrance
  const satDelta = (edits.saturation || 0) / 100;
  const vibDelta = ((edits.vibrance || 0) / 100) * 0.65;
  const totalSaturation = Math.max(0, Math.min(3.0, 1.0 + satDelta + vibDelta));

  // 4. Temperature & Tint (rendered independently so both work together)
  const temp = edits.temperature || 0;
  const tint = edits.tint || 0;

  let tintOverlayColor: string | undefined;
  let tintOverlayOpacity: number | undefined;
  if (Math.abs(temp) > 1) {
    if (temp > 0) {
      tintOverlayColor = '#ffaa33';
      tintOverlayOpacity = Math.min(0.38, (temp / 100) * 0.38);
    } else {
      tintOverlayColor = '#3388ff';
      tintOverlayOpacity = Math.min(0.38, (Math.abs(temp) / 100) * 0.38);
    }
  }

  let secondaryTintColor: string | undefined;
  let secondaryTintOpacity: number | undefined;
  if (Math.abs(tint) > 1) {
    if (tint > 0) {
      secondaryTintColor = '#ee33bb';
      secondaryTintOpacity = Math.min(0.28, (tint / 100) * 0.28);
    } else {
      secondaryTintColor = '#33dd55';
      secondaryTintOpacity = Math.min(0.28, (Math.abs(tint) / 100) * 0.28);
    }
  }

  // 5. Transform: Rotate, Flip H, Flip V
  const rotateDeg = edits.rotate || 0;
  const scaleX = edits.flip_h === 1 ? -1 : 1;
  const scaleY = edits.flip_v === 1 ? -1 : 1;

  const transform = `rotate(${rotateDeg}deg) scale(${scaleX}, ${scaleY})`;
  const filter = `brightness(${totalBrightness.toFixed(3)}) contrast(${finalContrast.toFixed(3)}) saturate(${totalSaturation.toFixed(3)})`;

  // 6. Vignette
  let vignetteStyle: React.CSSProperties | undefined;
  const vignette = edits.vignette || 0;
  if (vignette !== 0) {
    const isDark = vignette < 0;
    const opacity = Math.min(0.85, (Math.abs(vignette) / 100) * 0.85);
    const color = isDark ? '0, 0, 0' : '255, 255, 255';
    vignetteStyle = {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      pointerEvents: 'none',
      background: `radial-gradient(ellipse at center, transparent 40%, rgba(${color}, ${opacity.toFixed(2)}) 100%)`
    };
  }

  return {
    filter,
    transform,
    vignetteStyle,
    tintOverlayColor,
    tintOverlayOpacity,
    secondaryTintColor,
    secondaryTintOpacity
  };
}
