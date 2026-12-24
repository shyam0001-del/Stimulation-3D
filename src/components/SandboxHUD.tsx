import React, { useEffect, useRef, useState } from 'react';
import { GameState, CVR_LANDMARKS, LandmarkLocation, AudioSettingsState } from '../types/game';
import { drawCampusMinimap } from '../utils/campusMinimap';
import {
  MapPin,
  Activity,
  Compass,
  RotateCcw,
  MousePointer,
  Gauge,
  Navigation2,
  ChevronDown,
  Navigation,
  Crosshair,
  Maximize2,
  Minimize2,
  Car,
  Zap,
  User,
  Sparkles,
  Clock,
  Sun,
  Moon,
  FastForward,
  Volume2,
  VolumeX,
} from 'lucide-react';

interface SandboxHUDProps {
  state: GameState;
  onResetPosition: () => void;
  onRequestPointerLock: () => void;
  onTeleport: (x: number, y: number, z: number) => void;
  onOpenCharacterSelect?: () => void;
  onSetRealTime?: () => void;
  onPreviewMinutes?: (totalMinutes: number) => void;
  onToggleAccelerated?: () => void;
  onUpdateAudio?: (
    patch: Partial<Pick<AudioSettingsState, 'masterVolume' | 'environmentalVolume' | 'birdVolume' | 'windVolume' | 'footstepVolume' | 'muted'>>
  ) => void;
}

export const SandboxHUD: React.FC<SandboxHUDProps> = ({
  state,
  onResetPosition,
  onRequestPointerLock,
  onTeleport,
  onOpenCharacterSelect,
  onSetRealTime,
  onPreviewMinutes,
  onToggleAccelerated,
  onUpdateAudio,
}) => {
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isTeleportOpen, setIsTeleportOpen] = useState(false);
  const [isMinimapExpanded, setIsMinimapExpanded] = useState(false);
  const [isAudioOpen, setIsAudioOpen] = useState(false);
  const [copiedTrace, setCopiedTrace] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyC') {
        onOpenCharacterSelect?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onOpenCharacterSelect]);

  const getFpsColor = (fps: number) => {
    if (fps >= 55) return 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10';
    if (fps >= 30) return 'text-amber-400 border-amber-500/30 bg-amber-500/10';
    return 'text-rose-400 border-rose-500/30 bg-rose-500/10';
  };

  // --- 2D Campus Minimap Rendering (CAD Master Blueprint) ---
  useEffect(() => {
    const canvas = minimapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawCampusMinimap(ctx, canvas.width, canvas.height, state.playerPosition, state.playerRotationY);
  }, [state.playerPosition, state.playerRotationY, isMinimapExpanded]);

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 md:p-5 select-none font-sans">
      {/* Top Bar: Header & Current Zone + 2D Campus Minimap */}
      <div className="flex flex-col sm:flex-row items-start justify-between gap-3 w-full">
        {/* Left: Project Badge & Active Zone */}
        <div className="flex flex-col gap-2 max-w-md">
          {/* Milestone Badge */}
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/85 backdrop-blur-md border border-slate-700/60 shadow-lg text-xs font-semibold tracking-wider text-slate-200">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
            </span>
            <span className="text-amber-400 font-bold">CVR CAMPUS SANDBOX</span>
            <span className="text-slate-500">•</span>
            <span className="text-slate-400 font-mono text-[11px]">MILESTONE 2</span>
          </div>

          {/* Dynamic Campus Zone Card */}
          <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-slate-900/90 backdrop-blur-xl border border-white/10 shadow-2xl transition-all duration-300">
            <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shadow-inner">
              <MapPin className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] uppercase tracking-widest text-slate-400 font-medium">
                  Current Campus Zone
                </span>
                <span className="px-1.5 py-0.2 text-[9px] font-mono rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                  ACTIVE
                </span>
              </div>
              <h1 className="text-base md:text-lg font-extrabold text-white tracking-tight flex items-center gap-2">
                {state.currentZone}
              </h1>
              <p className="text-xs text-slate-300 font-medium line-clamp-1">
                {state.zoneDescription}
              </p>
            </div>
          </div>

          {/* Quick Action Pills: Character Select & Quick Teleport */}
          <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
            {/* Student Avatar Selector Button [C] */}
            <button
              onClick={onOpenCharacterSelect}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500/20 via-slate-900/90 to-amber-500/10 hover:from-amber-500/30 text-xs font-semibold text-amber-300 border border-amber-500/30 shadow-lg backdrop-blur-md transition-all active:scale-95 cursor-pointer"
              title="Change Student Character / Avatar (C)"
            >
              <User className="w-3.5 h-3.5 text-amber-400" />
              <span>
                Avatar: <strong className="text-white">{state.activeCharacterName || 'Aarav'}</strong>
              </span>
              <kbd className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-200 border border-amber-500/40 text-[10px] font-mono font-bold ml-0.5">
                C
              </kbd>
            </button>

            {/* Quick Landmark Teleporter (Interactive) */}
            <div className="relative">
              <button
                onClick={() => setIsTeleportOpen(!isTeleportOpen)}
                className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 text-xs font-semibold text-slate-200 border border-white/10 shadow-lg backdrop-blur-md transition-all active:scale-95 cursor-pointer"
              >
                <div className="flex items-center gap-1.5">
                  <Crosshair className="w-3.5 h-3.5 text-amber-400" />
                  <span>Quick Landmark Teleport</span>
                </div>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                    isTeleportOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isTeleportOpen && (
                <div className="absolute top-full left-0 mt-1.5 w-72 max-h-64 overflow-y-auto p-1.5 rounded-xl bg-slate-900/95 border border-white/15 shadow-2xl backdrop-blur-xl z-50 flex flex-col gap-1">
                <div className="px-2 py-1 text-[10px] uppercase font-bold tracking-wider text-slate-400">
                  Select Campus Landmark
                </div>
                {CVR_LANDMARKS.map((landmark) => (
                  <button
                    key={landmark.name}
                    onClick={() => {
                      onTeleport(landmark.x, landmark.y, landmark.z);
                      setIsTeleportOpen(false);
                    }}
                    className={`flex items-start justify-between p-2 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                      state.currentZone === landmark.name
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        : 'text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    <div>
                      <div className="font-bold">{landmark.shortLabel}</div>
                      <div className="text-[10px] text-slate-400 line-clamp-1">
                        {landmark.description}
                      </div>
                    </div>
                    <span className="font-mono text-[9px] text-slate-500 shrink-0 ml-1">
                      {landmark.x},{landmark.z}
                    </span>
                  </button>
                ))}
              </div>
            )}
            </div>
          </div>

          {/* Compact Hyderabad IST Time & Day/Night Preview Controls */}
          {state.dayNight && (
            <div
              className="pointer-events-auto w-full max-w-[360px] px-3 py-2 rounded-xl bg-slate-900/90 border border-white/15 shadow-lg backdrop-blur-md flex flex-col gap-1.5"
              aria-label="Hyderabad Time and Day Night Controls"
              onMouseDown={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5">
                  {state.dayNight.solarElevationDeg >= 0 ? (
                    <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  )}
                  <span className="font-mono font-bold text-white">
                    {state.dayNight.formattedTime24.slice(0, 5)} IST
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-200 font-medium truncate">
                    {state.dayNight.phase}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className="text-[10px] text-slate-400 font-mono hidden sm:inline"
                    title={`${state.dayNight.moonPhaseName} (${state.dayNight.moonIlluminationPct}% lit) • Sunrise ${state.dayNight.sunriseFormatted} • Sunset ${state.dayNight.sunsetFormatted}`}
                  >
                    ☾ {state.dayNight.moonIlluminationPct}%
                  </span>
                  <span
                    data-daynight-mode={state.dayNight.mode}
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold tracking-wider border ${
                      state.dayNight.mode === 'REAL_TIME'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                        : state.dayNight.mode === 'ACCELERATED'
                        ? 'bg-sky-500/20 text-sky-300 border-sky-500/35'
                        : 'bg-amber-500/20 text-amber-300 border-amber-500/35'
                    }`}
                  >
                    {state.dayNight.mode === 'REAL_TIME'
                      ? 'REAL TIME'
                      : state.dayNight.mode === 'ACCELERATED'
                      ? 'ACCEL 60×'
                      : 'PREVIEW'}
                  </span>
                </div>
              </div>

              {/* Time Scrubbing Slider (00:00 - 23:59) */}
              <div className="flex items-center gap-2">
                <span className="text-[9px] font-mono text-slate-400">00:00</span>
                <input
                  type="range"
                  min={0}
                  max={1439}
                  step={1}
                  aria-label="Time of day slider"
                  value={Math.floor(state.dayNight.minutesSinceMidnight) % 1440}
                  onMouseDown={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    onPreviewMinutes?.(Number(e.target.value));
                  }}
                  onMouseUp={(e) => e.currentTarget.blur()}
                  onTouchEnd={(e) => e.currentTarget.blur()}
                  className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-400"
                />
                <span className="text-[9px] font-mono text-slate-400">23:59</span>
              </div>

              {/* Mode Selection & Reset to Real Time */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-time-action="realtime"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSetRealTime?.();
                      e.currentTarget.blur();
                    }}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-all cursor-pointer ${
                      state.dayNight.mode === 'REAL_TIME'
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                        : 'bg-slate-800/80 text-slate-300 hover:text-white border-white/10'
                    }`}
                  >
                    <Clock className="w-2.5 h-2.5" />
                    <span>Real Time</span>
                  </button>
                  <button
                    type="button"
                    data-time-action="preview"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPreviewMinutes?.(Math.floor(state.dayNight!.minutesSinceMidnight));
                      e.currentTarget.blur();
                    }}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-all cursor-pointer ${
                      state.dayNight.mode === 'PREVIEW'
                        ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                        : 'bg-slate-800/80 text-slate-300 hover:text-white border-white/10'
                    }`}
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    data-time-action="accelerated"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleAccelerated?.();
                      e.currentTarget.blur();
                    }}
                    title="Complete 24 hours in 24 minutes (60x speed)"
                    className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-all cursor-pointer ${
                      state.dayNight.mode === 'ACCELERATED'
                        ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                        : 'bg-slate-800/80 text-slate-300 hover:text-white border-white/10'
                    }`}
                  >
                    <FastForward className="w-2.5 h-2.5" />
                    <span>60× Cycle</span>
                  </button>
                </div>

                <button
                  type="button"
                  data-time-action="reset-realtime"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSetRealTime?.();
                    e.currentTarget.blur();
                  }}
                  title="Reset back to live Hyderabad IST time"
                  className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-all cursor-pointer ${
                    state.dayNight.mode !== 'REAL_TIME'
                      ? 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/30 border-amber-400/40'
                      : 'bg-slate-800/50 text-slate-400 hover:text-slate-200 border-white/5'
                  }`}
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Reset IST</span>
                </button>
              </div>
            </div>
          )}

          {/* Compact Spatial Audio Settings Pill & Collapsible Mixer */}
          {state.audio && (
            <div
              className="pointer-events-auto relative w-full max-w-[360px]"
              aria-label="Environmental Audio Controls"
              onMouseDown={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/15 shadow-lg backdrop-blur-md text-[11px]">
                <button
                  type="button"
                  data-audio-action="toggle-panel"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsAudioOpen((v) => !v);
                    e.currentTarget.blur();
                  }}
                  className="flex items-center gap-1.5 text-slate-200 hover:text-white font-semibold cursor-pointer"
                >
                  {state.audio.muted ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span>Audio</span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {state.audio.muted ? 'MUTED' : `${Math.round(state.audio.masterVolume * 100)}%`}
                  </span>
                  <ChevronDown
                    className={`w-3 h-3 text-slate-400 transition-transform ${isAudioOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                <button
                  type="button"
                  data-audio-action="toggle-mute"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateAudio?.({ muted: !state.audio!.muted });
                    e.currentTarget.blur();
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-all cursor-pointer ${
                    state.audio.muted
                      ? 'bg-rose-500/20 text-rose-200 border-rose-400/40'
                      : 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35 hover:bg-emerald-500/25'
                  }`}
                >
                  {state.audio.muted ? 'Unmute' : 'Mute'}
                </button>
              </div>

              {isAudioOpen && (
                <div className="mt-1.5 p-2.5 rounded-xl bg-slate-900/95 border border-white/15 shadow-2xl backdrop-blur-xl flex flex-col gap-1.5 text-[11px]">
                  {[
                    { key: 'masterVolume' as const, label: 'Master', val: state.audio.masterVolume },
                    { key: 'environmentalVolume' as const, label: 'Environment', val: state.audio.environmentalVolume },
                    { key: 'birdVolume' as const, label: 'Birds', val: state.audio.birdVolume },
                    { key: 'windVolume' as const, label: 'Wind & Leaves', val: state.audio.windVolume },
                    { key: 'footstepVolume' as const, label: 'Footsteps', val: state.audio.footstepVolume ?? 0.75 },
                  ].map((ch) => (
                    <div key={ch.key} className="flex items-center justify-between gap-2">
                      <span className="text-slate-300 w-24 shrink-0 text-[10px] font-medium">{ch.label}</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        aria-label={`${ch.label} volume`}
                        data-audio-slider={ch.key}
                        value={Math.round(ch.val * 100)}
                        onMouseDown={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          onUpdateAudio?.({ [ch.key]: Number(e.target.value) / 100 });
                        }}
                        onMouseUp={(e) => e.currentTarget.blur()}
                        onTouchEnd={(e) => e.currentTarget.blur()}
                        className="w-full h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-emerald-400"
                      />
                      <span className="w-8 text-right font-mono text-[10px] text-slate-300">
                        {Math.round(ch.val * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Temporary Live Animation Diagnostics Panel (for diagnosing live browser Run playback) */}
          {state.animDiag && (
            <div className="pointer-events-auto w-72 rounded-xl bg-slate-900/85 backdrop-blur-md border border-cyan-500/30 shadow-xl px-3 py-2 text-[10px] font-mono text-slate-200 space-y-1">
              <div className="flex items-center justify-between border-b border-white/10 pb-1">
                <span className="font-bold text-cyan-300 uppercase tracking-wider">Anim Diag (Temp)</span>
                <button
                  onClick={() => {
                    const ge = (window as unknown as { __gameEngine?: { player?: { getAnimationDiagnosticTrace?: () => unknown[] } } }).__gameEngine;
                    const trace = ge?.player?.getAnimationDiagnosticTrace?.() ?? [];
                    void navigator.clipboard?.writeText(JSON.stringify(trace, null, 2));
                    setCopiedTrace(true);
                    setTimeout(() => setCopiedTrace(false), 1500);
                  }}
                  className="px-1.5 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 border border-cyan-400/40 cursor-pointer"
                >
                  {copiedTrace ? 'Copied!' : 'Copy Trace'}
                </button>
              </div>
              <div className="flex justify-between">
                <span>Act: <strong className="text-white">{state.animDiag.actionName}</strong> ({state.animDiag.actionTime}/{state.animDiag.actionDuration}s)</span>
                <span>x{state.animDiag.timeScale}</span>
              </div>
              <div className="text-slate-300">
                W: i:{state.animDiag.idleWeight} w:{state.animDiag.walkWeight} r:{state.animDiag.runWeight} j:{state.animDiag.jumpWeight}
              </div>
              <div className="text-amber-300">
                Legs°: LH:{state.animDiag.leftHipDeg} RH:{state.animDiag.rightHipDeg} | LK:{state.animDiag.leftKneeDeg} RK:{state.animDiag.rightKneeDeg}
              </div>
              <div className="text-slate-400">
                g:{state.animDiag.grounded ? 'Y' : 'N'} blk:{state.animDiag.blocked ? 'Y' : 'N'} p:{state.animDiag.paused ? 'Y' : 'N'} st:{state.animDiag.stairState} tr:{state.animDiag.traversalState}
              </div>
            </div>
          )}
        </div>

        {/* Right: Live 2D Campus Minimap & Telemetry */}
        <div className="flex flex-col items-end gap-2.5">
          {/* 2D Campus Minimap Card */}
          <div className="pointer-events-auto relative rounded-2xl overflow-hidden bg-slate-900/90 border border-white/15 shadow-2xl backdrop-blur-xl p-1.5">
            <div className="relative">
              <canvas
                ref={minimapCanvasRef}
                width={isMinimapExpanded ? 240 : 160}
                height={isMinimapExpanded ? 240 : 160}
                className="rounded-xl block"
              />
              <button
                onClick={() => setIsMinimapExpanded(!isMinimapExpanded)}
                title={isMinimapExpanded ? 'Minimize Map' : 'Expand Map'}
                className="absolute top-1 right-1 p-1 rounded-md bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white border border-white/10 text-xs cursor-pointer shadow-md"
              >
                {isMinimapExpanded ? (
                  <Minimize2 className="w-3 h-3" />
                ) : (
                  <Maximize2 className="w-3 h-3" />
                )}
              </button>
            </div>
            <div className="flex items-center justify-between px-2 pt-1.5 text-[10px] font-mono text-slate-400">
              <span className="flex items-center gap-1">
                <Navigation className="w-2.5 h-2.5 text-amber-400" />
                <span>420m×420m</span>
              </span>
              <span className="text-white font-bold font-mono">
                {state.playerPosition.x}, {state.playerPosition.z}
              </span>
            </div>
          </div>

          {/* Telemetry Pills */}
          <div className="flex items-center gap-2">
            {/* FPS Pill */}
            <div
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border backdrop-blur-md shadow-lg text-xs font-mono font-bold transition-colors ${getFpsColor(
                state.fps
              )}`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>{state.fps} FPS</span>
            </div>

            {/* Coordinates & Speed */}
            <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-slate-900/80 backdrop-blur-md border border-white/10 shadow-lg text-xs font-mono text-slate-200">
              <div className="flex items-center gap-1 text-slate-400">
                <Gauge className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  <strong className="text-white">{state.playerSpeed}</strong> m/s
                </span>
                {state.isSprinting && Number(state.playerSpeed) > 0.25 && (
                  <span className="px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[9px] font-sans font-bold">
                    SPRINT
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Contextual Vehicle Interaction Prompt [F] */}
      {state.vehicleInteraction && (
        <div className="flex justify-center mb-3 pointer-events-auto">
          {state.vehicleInteraction.isDriving ? (
            <div className="flex items-center gap-3 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-950/90 via-slate-900/95 to-emerald-950/90 border border-emerald-500/40 shadow-2xl backdrop-blur-xl animate-pulse">
              <div className="flex items-center gap-2">
                <Car className="w-5 h-5 text-emerald-400" />
                <span className="text-sm font-bold text-white tracking-wide">
                  {state.vehicleInteraction.vehicleName}
                </span>
              </div>
              <div className="h-4 w-px bg-white/20" />
              <div className="flex items-center gap-1.5">
                <Gauge className="w-4 h-4 text-amber-400" />
                <span className="text-sm font-black font-mono text-amber-300">
                  {state.vehicleInteraction.speedKmh} km/h
                </span>
              </div>
              <div className="h-4 w-px bg-white/20" />
              <div className="flex items-center gap-1.5 text-xs text-slate-300">
                <kbd className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-black font-mono text-xs shadow-md">
                  F
                </kbd>
                <span className="font-semibold text-amber-200">Get off</span>
              </div>
              <span className="text-[11px] text-slate-400 hidden sm:inline">• WASD to Drive • SPACE Handbrake</span>
            </div>
          ) : (
            <div className="flex items-center gap-3 px-5 py-2.5 rounded-2xl bg-slate-900/90 border border-amber-500/50 shadow-2xl backdrop-blur-xl animate-bounce">
              <Car className="w-5 h-5 text-amber-400" />
              <span className="text-sm font-semibold text-slate-200">
                Nearby: <strong className="text-amber-300 font-bold">{state.vehicleInteraction.vehicleName}</strong>
              </span>
              <div className="flex items-center gap-1.5">
                <kbd className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black font-mono text-xs shadow-md transition-all">
                  F
                </kbd>
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Get on
                </span>
              </div>
            </div>
          )}

          {/* Temporary Live Animation Diagnostics Panel (for diagnosing live browser Run playback) */}
          {state.animDiag && (
            <div className="pointer-events-auto w-72 rounded-xl bg-slate-900/85 backdrop-blur-md border border-cyan-500/30 shadow-xl px-3 py-2 text-[10px] font-mono text-slate-200 space-y-1">
              <div className="flex items-center justify-between border-b border-white/10 pb-1">
                <span className="font-bold text-cyan-300 uppercase tracking-wider">Anim Diag (Temp)</span>
                <button
                  onClick={() => {
                    const ge = (window as unknown as { __gameEngine?: { player?: { getAnimationDiagnosticTrace?: () => unknown[] } } }).__gameEngine;
                    const trace = ge?.player?.getAnimationDiagnosticTrace?.() ?? [];
                    void navigator.clipboard?.writeText(JSON.stringify(trace, null, 2));
                    setCopiedTrace(true);
                    setTimeout(() => setCopiedTrace(false), 1500);
                  }}
                  className="px-1.5 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 border border-cyan-400/40 cursor-pointer"
                >
                  {copiedTrace ? 'Copied!' : 'Copy Trace'}
                </button>
              </div>
              <div className="flex justify-between">
                <span>Act: <strong className="text-white">{state.animDiag.actionName}</strong> ({state.animDiag.actionTime}/{state.animDiag.actionDuration}s)</span>
                <span>x{state.animDiag.timeScale}</span>
              </div>
              <div className="text-slate-300">
                W: i:{state.animDiag.idleWeight} w:{state.animDiag.walkWeight} r:{state.animDiag.runWeight} j:{state.animDiag.jumpWeight}
              </div>
              <div className="text-amber-300">
                Legs°: LH:{state.animDiag.leftHipDeg} RH:{state.animDiag.rightHipDeg} | LK:{state.animDiag.leftKneeDeg} RK:{state.animDiag.rightKneeDeg}
              </div>
              <div className="text-slate-400">
                g:{state.animDiag.grounded ? 'Y' : 'N'} blk:{state.animDiag.blocked ? 'Y' : 'N'} p:{state.animDiag.paused ? 'Y' : 'N'} st:{state.animDiag.stairState} tr:{state.animDiag.traversalState}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Bar: Navigation Controls & Quick Action Buttons */}
      <div className="flex flex-col sm:flex-row items-end sm:items-end justify-between gap-3 w-full">
        {/* Controls Hint Card */}
        <div className="w-full sm:w-auto p-3.5 rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-white/10 shadow-2xl">
          <div className="flex items-center gap-1.5 mb-2 text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            <Navigation2 className="w-3.5 h-3.5 text-amber-400" />
            <span>Navigation Controls</span>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-xs">
            {/* WASD */}
            <div className="flex items-center gap-1.5">
              <div className="flex gap-0.5">
                {['W', 'A', 'S', 'D'].map((key) => (
                  <kbd
                    key={key}
                    className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] font-bold text-slate-200 shadow-sm"
                  >
                    {key}
                  </kbd>
                ))}
              </div>
              <span className="text-slate-300 font-medium">Move</span>
            </div>

            <span className="hidden sm:inline text-slate-600">•</span>

            {/* Shift Sprint */}
            <div className="flex items-center gap-1.5">
              <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] font-bold text-slate-200 shadow-sm">
                Shift
              </kbd>
              <span className="text-slate-300 font-medium">Sprint (6.0m/s)</span>
            </div>

            <span className="hidden sm:inline text-slate-600">•</span>

            {/* Space Jump */}
            <div className="flex items-center gap-1.5">
              <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] font-bold text-slate-200 shadow-sm">
                Space
              </kbd>
              <span className="text-slate-300 font-medium">Jump</span>
            </div>

            <span className="hidden sm:inline text-slate-600">•</span>

            {/* Mouse Look & Drag */}
            <div className="flex items-center gap-1.5">
              <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] font-bold text-slate-200 shadow-sm">
                Mouse / Drag
              </kbd>
              <span className="text-slate-300 font-medium">Orbit Look</span>
            </div>

            <span className="hidden sm:inline text-slate-600">•</span>

            {/* Character C */}
            <div className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] font-bold text-slate-200 shadow-sm">
                C
              </kbd>
              <span className="text-slate-300 font-medium">Avatar</span>
            </div>

            <span className="hidden sm:inline text-slate-600">•</span>

            {/* Reset R */}
            <div className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] font-bold text-slate-200 shadow-sm">
                R
              </kbd>
              <span className="text-slate-300 font-medium">Reset Gate</span>
            </div>

            <span className="hidden sm:inline text-slate-600">•</span>

            {/* Toggle HUD H */}
            <div className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] font-bold text-slate-200 shadow-sm">
                H
              </kbd>
              <span className="text-slate-300 font-medium">Toggle HUD</span>
            </div>
          </div>
        </div>

        {/* Right Interactive Buttons */}
        <div className="flex items-center gap-2 pointer-events-auto">
          {/* Pointer Lock Status Toggle */}
          <button
            onClick={onRequestPointerLock}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold backdrop-blur-md border shadow-lg transition-all active:scale-95 cursor-pointer ${
              state.isPointerLocked
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-slate-900/80 text-slate-300 hover:text-white border-white/10 hover:border-white/20'
            }`}
          >
            <MousePointer className="w-3.5 h-3.5" />
            <span>
              {state.isPointerLocked ? 'Pointer Locked (ESC to free)' : 'Click to Lock Look'}
            </span>
          </button>

          {/* Reset Position Button */}
          <button
            onClick={onResetPosition}
            title="Reset position to Main Entrance Gate (R)"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900/80 hover:bg-slate-800/90 text-slate-200 hover:text-white border border-white/10 shadow-lg text-xs font-semibold backdrop-blur-md transition-all active:scale-95 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Reset Gate (R)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
