import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  Undo2,
  Redo2,
  RotateCcw,
  Download,
  Sparkles,
  Bookmark,
  SunMedium,
  Palette,
  Focus,
  Crop,
  BarChart2,
  Eye,
  Maximize2,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  Copy,
  ClipboardCheck,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Star,
  Heart,
  Flag,
  Plus,
  Loader2,
  Wand2
} from 'lucide-react';
import { useApp } from '../../hooks/useApp';
import { EditParameters } from '../../types/models';
import { resolveMediaUrl } from '../../utils/mediaUrl';
import { computePreviewFilterStyle } from '../../utils/previewFilters';
import { LightboxModal } from '../common/LightboxModal';

type EditorToolTab = 'ai' | 'presets' | 'light' | 'color' | 'detail' | 'effects' | 'info';

interface SliderMeta {
  label: string;
  param: keyof EditParameters;
  min: number;
  max: number;
  step: number;
  unit?: string;
  trackGradient?: string;
}

export const MobilePhotoEditor: React.FC = () => {
  const {
    photos,
    activePhoto,
    activePhotoMetadata,
    activeEdits,
    activeAnalysis,
    isAnalyzing,
    presets,
    canUndo,
    canRedo,
    copiedEdits,
    undo,
    redo,
    resetEdits,
    selectPhoto,
    previewEditParam,
    commitEditParam,
    autoEnhanceActivePhoto,
    applyPresetToActive,
    saveCurrentAsPreset,
    deletePreset,
    rotatePhoto,
    flipPhoto,
    copyEdits,
    pasteEdits,
    updateRating,
    updateFlag,
    toggleFavorite,
    deletePhoto,
    setMobileTab,
    setCurrentView,
    setIsExportModalOpen,
    setIsAiAssistantOpen
  } = useApp();

  const [activeTool, setActiveTool] = useState<EditorToolTab>('light');
  const [isHoldingBefore, setIsHoldingBefore] = useState(false);
  const [isBeforePinned, setIsBeforePinned] = useState(false);
  const [showLightbox, setShowLightbox] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [isSavingPreset, setIsSavingPreset] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [appliedPresetId, setAppliedPresetId] = useState<string | null>(null);

  // Canvas pinch-to-zoom & pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const pinchDistRef = useRef<number | null>(null);
  const pinchZoomRef = useRef(1);
  const panStartRef = useRef<{ x: number; y: number } | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapRef = useRef(0);

  // Slider drag baseline for single clean Undo snapshot
  const dragBaselineRef = useRef<EditParameters | null>(null);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setAppliedPresetId(null);
  }, [activePhoto?.id]);

  if (!activePhoto) {
    return (
      <div style={styles.emptyWrap}>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 14 }}>No photo selected for editing.</p>
        <button
          style={styles.backPill}
          onClick={() => {
            setMobileTab('grid');
            setCurrentView('library');
          }}
        >
          <ArrowLeft size={16} /> Back to Photos
        </button>
      </div>
    );
  }

  const currentIdx = photos.findIndex(p => p.id === activePhoto.id);
  const showBefore = isHoldingBefore || isBeforePinned;
  const previewStyle = computePreviewFilterStyle(activeEdits, showBefore);
  const imgUrl = resolveMediaUrl(activePhoto.preview_path || activePhoto.thumbnail_path || activePhoto.file_path);

  const hasNonZero = (keys: Array<keyof EditParameters>) =>
    Boolean(activeEdits && keys.some(k => Math.abs((activeEdits[k] as number) || 0) > 0.001));

  const toolTabs: Array<{ id: EditorToolTab; label: string; icon: React.ReactNode; activeDot?: boolean }> = [
    { id: 'ai', label: 'AI Auto', icon: <Sparkles size={16} />, activeDot: Boolean(activeAnalysis) },
    { id: 'presets', label: 'Presets', icon: <Bookmark size={16} /> },
    {
      id: 'light',
      label: 'Light',
      icon: <SunMedium size={16} />,
      activeDot: hasNonZero(['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'])
    },
    {
      id: 'color',
      label: 'Color',
      icon: <Palette size={16} />,
      activeDot: hasNonZero(['temperature', 'tint', 'vibrance', 'saturation'])
    },
    {
      id: 'detail',
      label: 'Detail',
      icon: <Focus size={16} />,
      activeDot: hasNonZero(['texture', 'clarity', 'dehaze', 'sharpening', 'noise_reduction'])
    },
    {
      id: 'effects',
      label: 'Effects',
      icon: <Crop size={16} />,
      activeDot: hasNonZero(['vignette', 'distortion', 'rotate', 'flip_h', 'flip_v'])
    },
    { id: 'info', label: 'Info', icon: <BarChart2 size={16} /> }
  ];

  const lightSliders: SliderMeta[] = [
    { label: 'Exposure', param: 'exposure', min: -3, max: 3, step: 0.05, unit: ' EV' },
    { label: 'Contrast', param: 'contrast', min: -100, max: 100, step: 1 },
    { label: 'Highlights', param: 'highlights', min: -100, max: 100, step: 1 },
    { label: 'Shadows', param: 'shadows', min: -100, max: 100, step: 1 },
    { label: 'Whites', param: 'whites', min: -100, max: 100, step: 1 },
    { label: 'Blacks', param: 'blacks', min: -100, max: 100, step: 1 }
  ];

  const colorSliders: SliderMeta[] = [
    {
      label: 'Temperature',
      param: 'temperature',
      min: -100,
      max: 100,
      step: 1,
      trackGradient: 'linear-gradient(90deg, #3b82f6 0%, #374151 50%, #f59e0b 100%)'
    },
    {
      label: 'Tint',
      param: 'tint',
      min: -100,
      max: 100,
      step: 1,
      trackGradient: 'linear-gradient(90deg, #22c55e 0%, #374151 50%, #ec4899 100%)'
    },
    {
      label: 'Vibrance',
      param: 'vibrance',
      min: -100,
      max: 100,
      step: 1,
      trackGradient: 'linear-gradient(90deg, #4b5563 0%, #374151 50%, #e2a439 100%)'
    },
    {
      label: 'Saturation',
      param: 'saturation',
      min: -100,
      max: 100,
      step: 1,
      trackGradient: 'linear-gradient(90deg, #52525b 0%, #374151 50%, #f43f5e 100%)'
    }
  ];

  const detailSliders: SliderMeta[] = [
    { label: 'Texture', param: 'texture', min: -100, max: 100, step: 1 },
    { label: 'Clarity', param: 'clarity', min: -100, max: 100, step: 1 },
    { label: 'Dehaze', param: 'dehaze', min: -100, max: 100, step: 1 },
    { label: 'Sharpening', param: 'sharpening', min: 0, max: 100, step: 1 },
    { label: 'Noise Reduction', param: 'noise_reduction', min: 0, max: 100, step: 1 }
  ];

  const effectsSliders: SliderMeta[] = [
    { label: 'Vignette', param: 'vignette', min: -100, max: 100, step: 1 },
    { label: 'Distortion', param: 'distortion', min: -100, max: 100, step: 1 }
  ];

  const renderTouchSlider = (meta: SliderMeta) => {
    const val = activeEdits ? (activeEdits[meta.param] as number) || 0 : 0;
    const isZero = Math.abs(val) < 0.001;
    const formatted = meta.step < 1 ? val.toFixed(2) : Math.round(val).toString();
    const displayVal = val > 0 ? `+${formatted}` : formatted;

    const pct = ((val - meta.min) / (meta.max - meta.min)) * 100;
    const isBipolar = meta.min < 0 && meta.max > 0;
    const defaultBg = isBipolar
      ? pct >= 50
        ? `linear-gradient(90deg, #2d313b 0%, #2d313b 50%, #e2a439 50%, #e2a439 ${pct}%, #2d313b ${pct}%, #2d313b 100%)`
        : `linear-gradient(90deg, #2d313b 0%, #2d313b ${pct}%, #e2a439 ${pct}%, #e2a439 50%, #2d313b 50%, #2d313b 100%)`
      : `linear-gradient(90deg, #e2a439 0%, #e2a439 ${pct}%, #2d313b ${pct}%, #2d313b 100%)`;

    const beginDrag = () => {
      if (!dragBaselineRef.current && activeEdits) {
        dragBaselineRef.current = { ...activeEdits };
      }
    };

    const endDrag = (latestVal: number) => {
      const base = dragBaselineRef.current;
      dragBaselineRef.current = null;
      commitEditParam(meta.param, latestVal, base);
    };

    return (
      <div key={meta.param} style={styles.sliderCard}>
        <div style={styles.sliderHeader}>
          <span style={styles.sliderLabel}>{meta.label}</span>
          <div style={styles.sliderRight}>
            <span
              style={{
                ...styles.sliderValuePill,
                color: isZero ? 'var(--text-muted)' : 'var(--accent-gold)'
              }}
            >
              {displayVal}
              {meta.unit || ''}
            </span>
            {!isZero && (
              <button
                style={styles.sliderResetBtn}
                onClick={() => commitEditParam(meta.param, 0, activeEdits)}
                title={`Reset ${meta.label}`}
              >
                <RotateCcw size={12} />
              </button>
            )}
          </div>
        </div>
        <input
          type="range"
          className="av-range-slider"
          min={meta.min}
          max={meta.max}
          step={meta.step}
          value={val}
          style={{
            background: meta.trackGradient || defaultBg
          }}
          onPointerDown={beginDrag}
          onTouchStart={beginDrag}
          onChange={(e) => {
            if (!dragBaselineRef.current && activeEdits) {
              dragBaselineRef.current = { ...activeEdits };
            }
            previewEditParam(meta.param, parseFloat(e.target.value));
          }}
          onPointerUp={(e) => endDrag(parseFloat((e.target as HTMLInputElement).value))}
          onTouchEnd={(e) => endDrag(parseFloat((e.target as HTMLInputElement).value))}
        />
      </div>
    );
  };

  // Canvas touch handlers (Press-and-hold Before/After + Pinch-to-Zoom + Pan)
  const getTouchDistance = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);

  const handleCanvasTouchStart = (e: React.TouchEvent) => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);

    if (e.touches.length === 2) {
      setIsHoldingBefore(false);
      pinchDistRef.current = getTouchDistance(e.touches[0], e.touches[1]);
      pinchZoomRef.current = zoom;
      panStartRef.current = null;
      return;
    }

    if (e.touches.length === 1) {
      const now = Date.now();
      const touch = e.touches[0];
      if (now - lastTapRef.current < 270) {
        if (zoom > 1.05) {
          setZoom(1);
          setPan({ x: 0, y: 0 });
        } else {
          setZoom(2.2);
        }
        lastTapRef.current = 0;
        return;
      }
      lastTapRef.current = now;

      if (zoom > 1.05) {
        panStartRef.current = { x: touch.clientX - pan.x, y: touch.clientY - pan.y };
      } else {
        // Hold > 180ms reveals Before (Original)
        holdTimerRef.current = setTimeout(() => {
          setIsHoldingBefore(true);
        }, 180);
      }
    }
  };

  const handleCanvasTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchDistRef.current) {
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      const nextZoom = Math.min(4, Math.max(1, pinchZoomRef.current * (dist / pinchDistRef.current)));
      setZoom(nextZoom);
      if (nextZoom <= 1.02) setPan({ x: 0, y: 0 });
      return;
    }

    if (e.touches.length === 1 && zoom > 1.05 && panStartRef.current) {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      setIsHoldingBefore(false);
      setPan({
        x: e.touches[0].clientX - panStartRef.current.x,
        y: e.touches[0].clientY - panStartRef.current.y
      });
    } else if (e.touches.length === 1) {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    }
  };

  const handleCanvasTouchEnd = (e: React.TouchEvent) => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    setIsHoldingBefore(false);
    if (e.touches.length < 2) pinchDistRef.current = null;
    panStartRef.current = null;
  };

  const makeHistogramPath = (data: number[], width: number, height: number): string => {
    if (!data || data.length === 0) return '';
    const step = width / (data.length - 1);
    let d = `M 0 ${height}`;
    for (let i = 0; i < data.length; i++) {
      d += ` L ${(i * step).toFixed(1)} ${(height - (data[i] / 100) * height).toFixed(1)}`;
    }
    return d + ` L ${width} ${height} Z`;
  };

  const hist = activeAnalysis?.measured?.histogram;

  return (
    <div style={styles.shell}>
      {/* 1. Studio Top Action Bar */}
      <header style={styles.topBar}>
        <button
          style={styles.backBtn}
          onClick={() => {
            setMobileTab('grid');
            setCurrentView('library');
          }}
        >
          <ArrowLeft size={17} />
          <span>Photos</span>
        </button>

        <div style={styles.navPhotoCluster}>
          <button
            style={{ ...styles.iconBtn, opacity: currentIdx > 0 ? 1 : 0.35 }}
            disabled={currentIdx <= 0}
            onClick={() => selectPhoto(photos[currentIdx - 1].id)}
            title="Previous photo"
          >
            <ChevronLeft size={16} />
          </button>
          <span style={styles.counterText}>
            {currentIdx + 1}/{photos.length}
          </span>
          <button
            style={{ ...styles.iconBtn, opacity: currentIdx < photos.length - 1 ? 1 : 0.35 }}
            disabled={currentIdx >= photos.length - 1}
            onClick={() => selectPhoto(photos[currentIdx + 1].id)}
            title="Next photo"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <div style={styles.topRightActions}>
          <button
            style={{ ...styles.iconBtn, opacity: canUndo ? 1 : 0.35 }}
            disabled={!canUndo}
            onClick={undo}
            title="Undo"
          >
            <Undo2 size={16} />
          </button>
          <button
            style={{ ...styles.iconBtn, opacity: canRedo ? 1 : 0.35 }}
            disabled={!canRedo}
            onClick={redo}
            title="Redo"
          >
            <Redo2 size={16} />
          </button>
          <button
            style={styles.iconBtn}
            onClick={resetEdits}
            title="Reset all adjustments"
          >
            <RotateCcw size={15} />
          </button>
          <button
            style={styles.exportBtn}
            onClick={() => setIsExportModalOpen(true)}
          >
            <Download size={14} />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* 2. Large Clean Photo Canvas */}
      <div
        style={styles.canvasArea}
        onTouchStart={handleCanvasTouchStart}
        onTouchMove={handleCanvasTouchMove}
        onTouchEnd={handleCanvasTouchEnd}
        onMouseDown={() => setIsHoldingBefore(true)}
        onMouseUp={() => setIsHoldingBefore(false)}
        onMouseLeave={() => setIsHoldingBefore(false)}
      >
        <div
          style={{
            ...styles.imageFrame,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`
          }}
        >
          <img
            src={imgUrl}
            alt={activePhoto.file_name}
            style={{
              ...styles.photoImg,
              filter: previewStyle.filter,
              transform: previewStyle.transform
            }}
            draggable={false}
          />
          {previewStyle.tintOverlayColor && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backgroundColor: previewStyle.tintOverlayColor,
                opacity: previewStyle.tintOverlayOpacity,
                mixBlendMode: 'soft-light',
                pointerEvents: 'none'
              }}
            />
          )}
          {previewStyle.secondaryTintColor && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backgroundColor: previewStyle.secondaryTintColor,
                opacity: previewStyle.secondaryTintOpacity,
                mixBlendMode: 'soft-light',
                pointerEvents: 'none'
              }}
            />
          )}
          {previewStyle.vignetteStyle && <div style={previewStyle.vignetteStyle} />}
        </div>

        {/* Floating Before/After Pill */}
        <div style={styles.topCanvasOverlay}>
          <div
            style={{
              ...styles.statusPill,
              backgroundColor: showBefore ? 'rgba(226, 164, 57, 0.92)' : 'rgba(15, 17, 21, 0.72)',
              color: showBefore ? '#000' : '#d1d5db'
            }}
          >
            {showBefore ? 'ORIGINAL (BEFORE)' : 'Hold photo to compare'}
          </div>
          {zoom > 1.05 && (
            <button
              style={styles.zoomResetPill}
              onClick={(e) => {
                e.stopPropagation();
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
            >
              {Math.round(zoom * 100)}% • Reset
            </button>
          )}
        </div>

        {/* Bottom-Left Quick Culling & Before/After Bar */}
        <div
          style={styles.bottomLeftOverlay}
          onTouchStart={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            style={{
              ...styles.overlayCircleBtn,
              ...(isBeforePinned ? styles.overlayCircleBtnActive : {})
            }}
            onClick={() => setIsBeforePinned(prev => !prev)}
            title="Pin Before / After"
          >
            <Eye size={15} />
          </button>
          <button
            style={{
              ...styles.overlayCircleBtn,
              color: activePhoto.is_favorite ? '#f43f5e' : '#e5e7eb'
            }}
            onClick={() => toggleFavorite(activePhoto.id)}
            title="Favorite"
          >
            <Heart size={15} fill={activePhoto.is_favorite ? '#f43f5e' : 'transparent'} />
          </button>
          <button
            style={{
              ...styles.overlayCircleBtn,
              color: activePhoto.flag === 'pick' ? '#22c55e' : '#e5e7eb'
            }}
            onClick={() => updateFlag(activePhoto.id, activePhoto.flag === 'pick' ? 'unflagged' : 'pick')}
            title="Pick"
          >
            <Flag size={14} />
          </button>
        </div>

        {/* Bottom-Right AI Prompt & Fullscreen Zoom */}
        <div
          style={styles.bottomRightOverlay}
          onTouchStart={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            style={styles.overlayCircleBtn}
            onClick={() => setIsAiAssistantOpen(true)}
            title="AI Prompt Assistant"
          >
            <Wand2 size={15} color="#e2a439" />
          </button>
          <button
            style={styles.overlayCircleBtn}
            onClick={() => setShowLightbox(true)}
            title="Fullscreen Lightbox"
          >
            <Maximize2 size={15} />
          </button>
        </div>
      </div>

      {/* 3. Horizontal 7-Tool Category Rail */}
      <div style={styles.toolRail}>
        {toolTabs.map(t => {
          const isActive = activeTool === t.id;
          return (
            <button
              key={t.id}
              style={{
                ...styles.toolTabBtn,
                color: isActive ? 'var(--accent-gold)' : 'var(--text-secondary)',
                borderBottom: isActive ? '2px solid var(--accent-gold)' : '2px solid transparent'
              }}
              onClick={() => setActiveTool(t.id)}
            >
              <div style={{ position: 'relative', display: 'flex' }}>
                {t.icon}
                {t.activeDot && <span style={styles.activeToolDot} />}
              </div>
              <span style={styles.toolTabLabel}>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 4. Focused 1-Thumb Active Tool Sheet */}
      <div style={styles.toolSheet}>
        {activeTool === 'ai' && (
          <div style={styles.sheetStack}>
            <button
              style={{
                ...styles.heroAiBtn,
                opacity: isAnalyzing ? 0.7 : 1
              }}
              disabled={isAnalyzing}
              onClick={autoEnhanceActivePhoto}
            >
              {isAnalyzing ? (
                <>
                  <Loader2 size={17} className="spin" />
                  <span>Analyzing Skin & Lighting...</span>
                </>
              ) : (
                <>
                  <Sparkles size={17} />
                  <span>1-Tap AI Auto-Grade (Melanin Safe)</span>
                </>
              )}
            </button>

            <button
              style={styles.secondaryPromptBtn}
              onClick={() => setIsAiAssistantOpen(true)}
            >
              <Wand2 size={15} color="var(--accent-gold)" />
              <span>Describe a Look with AI Assistant...</span>
            </button>

            {activeAnalysis?.skin ? (
              <div style={styles.skinSummaryCard}>
                <div style={styles.skinCardTop}>
                  <div style={styles.skinPill}>
                    <ShieldCheck size={14} color="#22c55e" />
                    <span>
                      {activeAnalysis.skin.detected
                        ? `${activeAnalysis.skin.dominantSpectrum.toUpperCase()} MELANIN PROTECTED`
                        : 'LANDSCAPE / GENERAL CALIBRATION'}
                    </span>
                  </div>
                  {activeAnalysis.skin.detected && (
                    <span style={styles.skinSubVal}>
                      {activeAnalysis.skin.skinPixelPercentage}% skin
                    </span>
                  )}
                </div>

                {activeAnalysis.skin.detected && (
                  <div style={styles.skinMiniGrid}>
                    <div style={styles.miniStat}>
                      <span style={styles.miniStatLabel}>Undertone</span>
                      <span style={styles.miniStatVal}>{activeAnalysis.skin.undertoneTendency}</span>
                    </div>
                    <div style={styles.miniStat}>
                      <span style={styles.miniStatLabel}>Skin Lum</span>
                      <span style={styles.miniStatVal}>{activeAnalysis.skin.meanLuminance}/255</span>
                    </div>
                    <div style={styles.miniStat}>
                      <span style={styles.miniStatLabel}>Ashy Risk</span>
                      <span style={styles.miniStatVal}>{activeAnalysis.skin.ashyRiskScore}/100</span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p style={styles.helperCopy}>
                Tap the gold button above to analyze real image pixels, preserve rich melanin tones without ashiness or highlight clipping, and auto-balance exposure & color.
              </p>
            )}
          </div>
        )}

        {activeTool === 'presets' && (
          <div style={styles.sheetStack}>
            <div style={styles.presetTopBar}>
              <div style={styles.chipScroller}>
                {['All', 'Melanin Studio', 'Portrait', 'Monochrome', 'User'].map(cat => (
                  <button
                    key={cat}
                    style={{
                      ...styles.catChip,
                      ...(selectedCategory === cat ? styles.catChipActive : {})
                    }}
                    onClick={() => setSelectedCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <button
                style={styles.saveLookBtn}
                onClick={() => setIsSavingPreset(v => !v)}
              >
                <Plus size={13} /> Save
              </button>
            </div>

            {isSavingPreset && (
              <div style={styles.savePresetBox}>
                <input
                  type="text"
                  placeholder="Preset name (e.g. Bronze Glow)..."
                  value={newPresetName}
                  onChange={e => setNewPresetName(e.target.value)}
                  style={styles.presetInput}
                />
                <button
                  style={styles.presetConfirmBtn}
                  disabled={!newPresetName.trim()}
                  onClick={async () => {
                    if (newPresetName.trim()) {
                      const created = await saveCurrentAsPreset(newPresetName.trim(), 'User');
                      setAppliedPresetId(created.id);
                      setNewPresetName('');
                      setIsSavingPreset(false);
                    }
                  }}
                >
                  Save
                </button>
              </div>
            )}

            <div style={styles.presetCardsGrid}>
              {presets
                .filter(p => selectedCategory === 'All' || p.category === selectedCategory)
                .map(p => {
                  const isApplied = appliedPresetId === p.id;
                  return (
                    <div
                      key={p.id}
                      style={{
                        ...styles.presetTile,
                        ...(isApplied ? styles.presetTileActive : {})
                      }}
                      onClick={() => {
                        setAppliedPresetId(p.id);
                        applyPresetToActive(p.id);
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div className="truncate" style={styles.presetTileName}>{p.name}</div>
                        <div style={styles.presetTileCat}>{p.category}</div>
                      </div>
                      {p.is_built_in === 0 && (
                        <button
                          style={styles.presetTileDel}
                          onClick={(e) => {
                            e.stopPropagation();
                            deletePreset(p.id);
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {activeTool === 'light' && (
          <div style={styles.slidersStack}>
            {lightSliders.map(renderTouchSlider)}
          </div>
        )}

        {activeTool === 'color' && (
          <div style={styles.slidersStack}>
            {colorSliders.map(renderTouchSlider)}
          </div>
        )}

        {activeTool === 'detail' && (
          <div style={styles.slidersStack}>
            {detailSliders.map(renderTouchSlider)}
          </div>
        )}

        {activeTool === 'effects' && (
          <div style={styles.sheetStack}>
            <div style={styles.transformGrid}>
              <button style={styles.transformBtn} onClick={() => rotatePhoto('ccw')}>
                <RotateCcw size={16} />
                <span>Rotate -90°</span>
              </button>
              <button style={styles.transformBtn} onClick={() => rotatePhoto('cw')}>
                <RotateCw size={16} />
                <span>Rotate +90°</span>
              </button>
              <button style={styles.transformBtn} onClick={() => flipPhoto('h')}>
                <FlipHorizontal2 size={16} />
                <span>Flip Horiz</span>
              </button>
              <button style={styles.transformBtn} onClick={() => flipPhoto('v')}>
                <FlipVertical2 size={16} />
                <span>Flip Vert</span>
              </button>
              <button style={styles.transformBtn} onClick={copyEdits}>
                <Copy size={16} color="#a78bfa" />
                <span>Copy Look</span>
              </button>
              <button
                style={{ ...styles.transformBtn, opacity: copiedEdits ? 1 : 0.45 }}
                disabled={!copiedEdits}
                onClick={pasteEdits}
              >
                <ClipboardCheck size={16} color="#34d399" />
                <span>Paste Look</span>
              </button>
            </div>
            <div style={styles.slidersStack}>
              {effectsSliders.map(renderTouchSlider)}
            </div>
          </div>
        )}

        {activeTool === 'info' && (
          <div style={styles.sheetStack}>
            {/* Star Rating Row */}
            <div style={styles.ratingStrip}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>Rating</span>
              <div style={{ display: 'flex', gap: 8 }}>
                {[1, 2, 3, 4, 5].map(star => (
                  <button
                    key={star}
                    onClick={() => updateRating(activePhoto.id, activePhoto.rating === star ? 0 : star)}
                  >
                    <Star
                      size={20}
                      color={star <= activePhoto.rating ? '#fbbf24' : '#4b5563'}
                      fill={star <= activePhoto.rating ? '#fbbf24' : 'transparent'}
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* Histogram */}
            <div style={styles.histogramBox}>
              {hist ? (
                <svg width="100%" height="78" viewBox="0 0 260 90" preserveAspectRatio="none">
                  <path d={makeHistogramPath(hist.r, 260, 90)} fill="rgba(239, 68, 68, 0.42)" />
                  <path d={makeHistogramPath(hist.g, 260, 90)} fill="rgba(34, 197, 94, 0.42)" />
                  <path d={makeHistogramPath(hist.b, 260, 90)} fill="rgba(59, 130, 246, 0.42)" />
                  <path d={makeHistogramPath(hist.l, 260, 90)} fill="none" stroke="rgba(255,255,255,0.88)" strokeWidth="1.3" />
                </svg>
              ) : (
                <div style={styles.histEmpty}>
                  <button style={styles.miniAnalyzeBtn} onClick={autoEnhanceActivePhoto}>
                    Tap AI Auto to compute live RGB Histogram
                  </button>
                </div>
              )}
            </div>

            {/* EXIF Readout */}
            <div style={styles.skinMiniGrid}>
              <div style={styles.miniStat}>
                <span style={styles.miniStatLabel}>Dimensions</span>
                <span style={styles.miniStatVal}>{activePhoto.width}×{activePhoto.height}</span>
              </div>
              <div style={styles.miniStat}>
                <span style={styles.miniStatLabel}>ISO</span>
                <span style={styles.miniStatVal}>{activePhotoMetadata?.iso || '—'}</span>
              </div>
              <div style={styles.miniStat}>
                <span style={styles.miniStatLabel}>Aperture</span>
                <span style={styles.miniStatVal}>{activePhotoMetadata?.aperture ? `ƒ/${activePhotoMetadata.aperture}` : '—'}</span>
              </div>
              <div style={styles.miniStat}>
                <span style={styles.miniStatLabel}>Shutter</span>
                <span style={styles.miniStatVal}>{activePhotoMetadata?.shutter_speed || '—'}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen Lightbox */}
      {showLightbox && (
        <LightboxModal
          photos={photos}
          initialPhotoId={activePhoto.id}
          onClose={() => setShowLightbox(false)}
          onRating={updateRating}
          onFavorite={toggleFavorite}
          onFlag={updateFlag}
          onDelete={(id) => {
            deletePhoto(id);
            setShowLightbox(false);
          }}
          getMediaUrl={(p) => resolveMediaUrl(p)}
        />
      )}
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  shell: {
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    height: '100%',
    backgroundColor: '#090a0c',
    overflow: 'hidden'
  },
  emptyWrap: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24
  },
  backPill: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '10px 18px',
    borderRadius: 999,
    backgroundColor: 'var(--accent-gold)',
    color: '#000',
    fontWeight: 700
  },
  topBar: {
    height: 48,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 10px',
    backgroundColor: '#131519',
    borderBottom: '1px solid var(--border-subtle)',
    flexShrink: 0,
    gap: 6
  },
  backBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    padding: '6px 10px',
    borderRadius: 8,
    backgroundColor: 'var(--bg-surface)',
    color: 'var(--text-primary)',
    fontWeight: 600,
    fontSize: 12
  },
  navPhotoCluster: {
    display: 'flex',
    alignItems: 'center',
    gap: 2
  },
  counterText: {
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
    color: 'var(--text-secondary)',
    minWidth: 32,
    textAlign: 'center'
  },
  topRightActions: {
    display: 'flex',
    alignItems: 'center',
    gap: 4
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'var(--text-primary)',
    backgroundColor: 'rgba(255,255,255,0.04)'
  },
  exportBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '7px 12px',
    borderRadius: 8,
    backgroundColor: 'var(--accent-gold)',
    color: '#000',
    fontWeight: 700,
    fontSize: 12,
    marginLeft: 2
  },
  canvasArea: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#07080a',
    touchAction: 'none',
    padding: 8
  },
  imageFrame: {
    position: 'relative',
    maxWidth: '100%',
    maxHeight: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transformOrigin: 'center center'
  },
  photoImg: {
    maxWidth: '100%',
    maxHeight: '100%',
    objectFit: 'contain',
    borderRadius: 4
  },
  topCanvasOverlay: {
    position: 'absolute',
    top: 10,
    left: '50%',
    transform: 'translateX(-50%)',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    zIndex: 10,
    pointerEvents: 'none'
  },
  statusPill: {
    padding: '4px 10px',
    borderRadius: 999,
    fontSize: 10,
    fontWeight: 700,
    letterSpacing: '0.04em',
    backdropFilter: 'blur(6px)'
  },
  zoomResetPill: {
    pointerEvents: 'auto',
    padding: '4px 10px',
    borderRadius: 999,
    fontSize: 10,
    fontWeight: 700,
    backgroundColor: 'rgba(59, 130, 246, 0.85)',
    color: '#fff'
  },
  bottomLeftOverlay: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    display: 'flex',
    gap: 6,
    zIndex: 15
  },
  bottomRightOverlay: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    display: 'flex',
    gap: 6,
    zIndex: 15
  },
  overlayCircleBtn: {
    width: 34,
    height: 34,
    borderRadius: '50%',
    backgroundColor: 'rgba(18, 20, 24, 0.78)',
    border: '1px solid rgba(255,255,255,0.12)',
    backdropFilter: 'blur(8px)',
    color: '#e5e7eb',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  overlayCircleBtnActive: {
    backgroundColor: 'rgba(226, 164, 57, 0.9)',
    color: '#000',
    borderColor: '#e2a439'
  },
  toolRail: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#14161b',
    borderTop: '1px solid var(--border-default)',
    borderBottom: '1px solid var(--border-subtle)',
    overflowX: 'auto',
    flexShrink: 0,
    padding: '0 4px'
  },
  toolTabBtn: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    padding: '9px 10px',
    minWidth: 52,
    flexShrink: 0,
    fontWeight: 600
  },
  toolTabLabel: {
    fontSize: 10,
    whiteSpace: 'nowrap'
  },
  activeToolDot: {
    position: 'absolute',
    top: -2,
    right: -4,
    width: 5,
    height: 5,
    borderRadius: '50%',
    backgroundColor: 'var(--accent-gold)'
  },
  toolSheet: {
    height: '38%',
    minHeight: 205,
    maxHeight: 300,
    backgroundColor: '#111317',
    overflowY: 'auto',
    padding: '12px 14px calc(14px + env(safe-area-inset-bottom, 0px)) 14px',
    flexShrink: 0
  },
  slidersStack: {
    display: 'flex',
    flexDirection: 'column',
    gap: 14
  },
  sliderCard: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6
  },
  sliderHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  sliderLabel: {
    fontSize: 13,
    fontWeight: 600,
    color: 'var(--text-primary)'
  },
  sliderRight: {
    display: 'flex',
    alignItems: 'center',
    gap: 6
  },
  sliderValuePill: {
    fontSize: 12,
    fontFamily: 'var(--font-mono)',
    fontWeight: 700,
    backgroundColor: '#1b1e24',
    padding: '2px 8px',
    borderRadius: 6
  },
  sliderResetBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.06)',
    color: 'var(--text-secondary)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  sheetStack: {
    display: 'flex',
    flexDirection: 'column',
    gap: 12
  },
  heroAiBtn: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: '13px 16px',
    borderRadius: 10,
    backgroundColor: 'var(--accent-gold)',
    color: '#000',
    fontWeight: 800,
    fontSize: 13,
    boxShadow: '0 6px 18px rgba(226, 164, 57, 0.28)'
  },
  secondaryPromptBtn: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: '11px 14px',
    borderRadius: 10,
    backgroundColor: '#1b1e24',
    border: '1px solid var(--border-default)',
    color: 'var(--text-primary)',
    fontWeight: 600,
    fontSize: 12
  },
  skinSummaryCard: {
    backgroundColor: '#17191e',
    border: '1px solid var(--border-default)',
    borderRadius: 10,
    padding: 12,
    display: 'flex',
    flexDirection: 'column',
    gap: 10
  },
  skinCardTop: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  skinPill: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 11,
    fontWeight: 700,
    color: '#4ade80'
  },
  skinSubVal: {
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
    color: 'var(--text-secondary)'
  },
  skinMiniGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(85px, 1fr))',
    gap: 8
  },
  miniStat: {
    backgroundColor: '#111317',
    borderRadius: 8,
    padding: '8px 10px',
    display: 'flex',
    flexDirection: 'column',
    gap: 2
  },
  miniStatLabel: {
    fontSize: 10,
    color: 'var(--text-muted)'
  },
  miniStatVal: {
    fontSize: 12,
    fontFamily: 'var(--font-mono)',
    fontWeight: 700,
    color: 'var(--text-primary)',
    textTransform: 'capitalize'
  },
  helperCopy: {
    fontSize: 12,
    color: 'var(--text-secondary)',
    lineHeight: 1.5
  },
  presetTopBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  chipScroller: {
    display: 'flex',
    gap: 6,
    overflowX: 'auto',
    paddingBottom: 2
  },
  catChip: {
    padding: '6px 12px',
    borderRadius: 999,
    backgroundColor: '#1b1e24',
    color: 'var(--text-secondary)',
    fontSize: 11,
    fontWeight: 600,
    whiteSpace: 'nowrap'
  },
  catChipActive: {
    backgroundColor: 'var(--accent-gold)',
    color: '#000'
  },
  saveLookBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    padding: '6px 10px',
    borderRadius: 8,
    backgroundColor: 'rgba(226, 164, 57, 0.15)',
    border: '1px solid rgba(226, 164, 57, 0.4)',
    color: 'var(--accent-gold)',
    fontSize: 11,
    fontWeight: 700,
    flexShrink: 0
  },
  savePresetBox: {
    display: 'flex',
    gap: 8
  },
  presetInput: {
    flex: 1,
    padding: '8px 10px',
    borderRadius: 8,
    fontSize: 13
  },
  presetConfirmBtn: {
    padding: '8px 14px',
    borderRadius: 8,
    backgroundColor: 'var(--accent-gold)',
    color: '#000',
    fontWeight: 700
  },
  presetCardsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: 8
  },
  presetTile: {
    backgroundColor: '#181b21',
    border: '1px solid var(--border-default)',
    borderRadius: 10,
    padding: '10px 12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6
  },
  presetTileActive: {
    borderColor: 'var(--accent-gold)',
    backgroundColor: 'rgba(226, 164, 57, 0.1)'
  },
  presetTileName: {
    fontSize: 12,
    fontWeight: 700,
    color: 'var(--text-primary)'
  },
  presetTileCat: {
    fontSize: 10,
    color: 'var(--text-muted)'
  },
  presetTileDel: {
    color: '#f87171',
    fontSize: 12,
    padding: 4
  },
  transformGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: 8
  },
  transformBtn: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    padding: '10px 6px',
    borderRadius: 10,
    backgroundColor: '#181b21',
    border: '1px solid var(--border-default)',
    fontSize: 11,
    fontWeight: 600,
    color: 'var(--text-primary)'
  },
  ratingStrip: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 12px',
    backgroundColor: '#17191e',
    borderRadius: 10
  },
  histogramBox: {
    height: 82,
    backgroundColor: '#07080a',
    borderRadius: 10,
    border: '1px solid var(--border-subtle)',
    overflow: 'hidden'
  },
  histEmpty: {
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  miniAnalyzeBtn: {
    padding: '7px 12px',
    borderRadius: 8,
    backgroundColor: '#1d2027',
    color: 'var(--accent-gold)',
    fontSize: 11,
    fontWeight: 600
  }
};
