import React, { useEffect, useRef, useState } from 'react';
import { GameState, CVR_LANDMARKS, AudioSettingsState } from '../types/game';
import { MobileInputAdapter } from '../game/MobileInputAdapter';
import { drawCampusMinimap } from '../utils/campusMinimap';
import { toggleMobileFullscreen, useMobileFullscreenState } from '../utils/mobileFullscreen';
import { MapPin, Crosshair, ChevronDown } from 'lucide-react';

interface MobileHUDProps {
  state: GameState;
  isPortrait: boolean;
  mobileInput: MobileInputAdapter | null;
  onTeleport: (x: number, y: number, z: number) => void;
  onUpdateAudio: (patch: Partial<Pick<AudioSettingsState, 'muted'>>) => void;
}

/** Clean white running human silhouette (PUBG mobile style) */
const RunSilhouetteIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden="true">
    <circle cx="14.5" cy="4.2" r="2.1" />
    <path
      d="M11.1 7.4L7.7 9.6c-.45.3-.58.9-.28 1.35.29.44.88.56 1.33.27l2.5-1.62 1.15 2.05-3.1 4.15H5.5c-.55 0-1 .45-1 1s.45 1 1 1h4.3c.32 0 .62-.15.8-.4l2.45-3.28 2.15 1.85-.85 3.6c-.13.54.2 1.08.74 1.21.54.13 1.08-.2 1.21-.74l1.08-4.55a1 1 0 0 0-.32-.99l-2.35-2.02 1.05-2.2 1.82 1.45c.43.34 1.06.27 1.4-.16.34-.43.27-1.06-.16-1.4l-2.88-2.3a1.2 1.2 0 0 0-1.03-.22l-3.81-.21Z"
      className={active ? 'text-amber-300' : 'text-white'}
    />
  </svg>
);

/** Clean white jumping human silhouette (PUBG mobile style) */
const JumpSilhouetteIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-7 h-7 text-white" fill="currentColor" aria-hidden="true">
    <circle cx="13" cy="4.2" r="2.1" />
    <path d="M9.6 8.3L6.6 5.9a.95.95 0 0 0-1.2 1.48l3.15 2.55 1.95 2.4-2.1 4.5-2.6.85a.95.95 0 1 0 .58 1.8l3.25-1.05c.29-.1.53-.3.66-.58l1.6-3.42 2.4 1.2.45 3.95a.95.95 0 0 0 .95.84h.11a.95.95 0 0 0 .84-1.05l-.55-4.75a1 1 0 0 0-.5-.76l-2.2-1.18.88-2.28 2.88.58a.95.95 0 1 0 .38-1.86l-3.78-.76a1.1 1.1 0 0 0-1.17.46L10.9 8.7l-1.3-.4Z" />
  </svg>
);

/** Clean white contextual action silhouette (vehicle entry/exit or vaulting figure) */
const ContextSilhouetteIcon: React.FC<{ hasVehicle: boolean; isDriving: boolean }> = ({
  hasVehicle,
  isDriving,
}) => {
  if (isDriving) {
    return (
      <svg viewBox="0 0 24 24" className="w-6 h-6 text-amber-300" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" y1="12" x2="9" y2="12" />
      </svg>
    );
  }
  if (hasVehicle) {
    return (
      <svg viewBox="0 0 24 24" className="w-6 h-6 text-emerald-300" fill="currentColor" aria-hidden="true">
        <path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h12v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-8l-2.08-5.99ZM6.85 7h10.29l1.04 3H5.81l1.04-3ZM19 17H5v-5h14v5Z" />
        <circle cx="7.5" cy="14.5" r="1.4" />
        <circle cx="16.5" cy="14.5" r="1.4" />
      </svg>
    );
  }
  // Default: PUBG-style climbing / vaulting over ledge human silhouette
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6 text-white" fill="currentColor" aria-hidden="true">
      <circle cx="11.5" cy="4.3" r="1.95" />
      <path d="M14.8 8.3l3.1 1.4a.9.9 0 0 1-.74 1.64l-3.05-1.38-1.4 2.3 2.55 2.65a1 1 0 0 1 .26.86l-.48 3.6a.95.95 0 0 1-1.88-.25l.4-3.02-2.6-2.6-2.75 2.25a.95.95 0 1 1-1.2-1.48l3.55-2.9 1.65-2.75-2.4.48a.9.9 0 1 1-.35-1.76l3.48-.7a1.1 1.1 0 0 1 1.07.35l1.03 1.31Z" />
      <rect x="3" y="19.2" width="18" height="2" rx="1" />
    </svg>
  );
};

/** Clean white speaker icon reflecting muted/unmuted audio state */
const SpeakerIcon: React.FC<{ muted: boolean }> = ({ muted }) => (
  <svg viewBox="0 0 24 24" className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none" />
    {muted ? (
      <>
        <line x1="21" y1="9" x2="15" y2="15" className="text-rose-400" stroke="currentColor" />
        <line x1="15" y1="9" x2="21" y2="15" className="text-rose-400" stroke="currentColor" />
      </>
    ) : (
      <>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M18.7 5.3a9 9 0 0 1 0 13.4" />
      </>
    )}
  </svg>
);

/** Clean white fullscreen expand/exit icon (no text) */
const FullscreenIcon: React.FC<{ isFullscreen: boolean }> = ({ isFullscreen }) => (
  <svg viewBox="0 0 24 24" className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {isFullscreen ? (
      <>
        <polyline points="4 14 10 14 10 20" />
        <polyline points="20 10 14 10 14 4" />
        <line x1="14" y1="10" x2="21" y2="3" />
        <line x1="3" y1="21" x2="10" y2="14" />
      </>
    ) : (
      <>
        <polyline points="15 3 21 3 21 9" />
        <polyline points="9 21 3 21 3 15" />
        <line x1="21" y1="3" x2="14" y2="10" />
        <line x1="3" y1="21" x2="10" y2="14" />
      </>
    )}
  </svg>
);

export const MobileHUD: React.FC<MobileHUDProps> = ({
  state,
  isPortrait,
  mobileInput,
  onTeleport,
  onUpdateAudio,
}) => {
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const joystickBaseRef = useRef<HTMLDivElement | null>(null);

  const [isTeleportOpen, setIsTeleportOpen] = useState(false);
  const [isMinimapExpanded, setIsMinimapExpanded] = useState(false);
  const [isSprinting, setIsSprinting] = useState(false);
  const [joyOffset, setJoyOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [runPressed, setRunPressed] = useState(false);
  const [jumpPressed, setJumpPressed] = useState(false);
  const [ctxPressed, setCtxPressed] = useState(false);
  const [mutePressed, setMutePressed] = useState(false);
  const [fsPressed, setFsPressed] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<number>(() => mobileInput?.getCameraZoomLevel() ?? 3);

  const joyTouchIdRef = useRef<number | null>(null);
  const jumpTouchIdRef = useRef<number | null>(null);
  const camTouchIdRef = useRef<number | null>(null);
  const prevCamTouchRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const muteTouchLockRef = useRef(false);
  const fsTouchLockRef = useRef(false);
  const zoomTouchLockRef = useRef(false);

  const { isFullscreen, fullscreenSupported } = useMobileFullscreenState(true);

  const isMuted = Boolean(state.audio?.muted) || (state.audio?.masterVolume ?? 1) <= 0.001;
  const maxJoyRadius = 42;

  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawCampusMinimap(ctx, canvas.width, canvas.height, state.playerPosition, state.playerRotationY);
  }, [state.playerPosition, state.playerRotationY, isMinimapExpanded]);

  // Safety cleanup on portrait rotation or unmount
  useEffect(() => {
    if (isPortrait) {
      joyTouchIdRef.current = null;
      jumpTouchIdRef.current = null;
      camTouchIdRef.current = null;
      setJoyOffset({ x: 0, y: 0 });
      setJumpPressed(false);
      setRunPressed(false);
      setCtxPressed(false);
      mobileInput?.resetAll();
    }
  }, [isPortrait, mobileInput]);

  useEffect(() => {
    if (mobileInput) {
      setZoomLevel(mobileInput.getCameraZoomLevel());
    }
  }, [mobileInput]);

  useEffect(() => {
    return () => {
      mobileInput?.resetAll();
    };
  }, [mobileInput]);

  const applyZoomDelta = (delta: number) => {
    const next = Math.max(1, Math.min(5, zoomLevel + delta));
    if (next === zoomLevel) return;
    const applied = mobileInput ? mobileInput.setCameraZoomLevel(next) : next;
    setZoomLevel(applied);
  };

  const updateJoystickFromPoint = (clientX: number, clientY: number) => {
    const el = joystickBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxJoyRadius) {
      const s = maxJoyRadius / dist;
      dx *= s;
      dy *= s;
    }
    setJoyOffset({ x: dx, y: dy });
    mobileInput?.setMoveStick(dx / maxJoyRadius, -dy / maxJoyRadius);
  };

  const resetJoystick = () => {
    joyTouchIdRef.current = null;
    setJoyOffset({ x: 0, y: 0 });
    mobileInput?.setMoveStick(0, 0);
  };

  // --- Full-screen right-side camera swipe handlers ---
  const handleSwipeTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isPortrait) return;
    if (e.target !== e.currentTarget) return;
    if (camTouchIdRef.current !== null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.clientX >= window.innerWidth * 0.35) {
        camTouchIdRef.current = t.identifier;
        prevCamTouchRef.current = { x: t.clientX, y: t.clientY };
        if (isTeleportOpen) setIsTeleportOpen(false);
        break;
      }
    }
  };

  const handleSwipeTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (camTouchIdRef.current === null) return;
    for (let i = 0; i < e.touches.length; i++) {
      const t = e.touches[i];
      if (t.identifier === camTouchIdRef.current) {
        e.preventDefault();
        const dx = t.clientX - prevCamTouchRef.current.x;
        const dy = t.clientY - prevCamTouchRef.current.y;
        prevCamTouchRef.current = { x: t.clientX, y: t.clientY };
        mobileInput?.rotateCamera(dx, dy);
        break;
      }
    }
  };

  const handleSwipeTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (camTouchIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === camTouchIdRef.current) {
        camTouchIdRef.current = null;
        break;
      }
    }
  };

  // --- Virtual Movement Joystick handlers ---
  const handleJoyTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (joyTouchIdRef.current !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    joyTouchIdRef.current = t.identifier;
    updateJoystickFromPoint(t.clientX, t.clientY);
  };

  const handleJoyTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (joyTouchIdRef.current === null) return;
    for (let i = 0; i < e.touches.length; i++) {
      const t = e.touches[i];
      if (t.identifier === joyTouchIdRef.current) {
        updateJoystickFromPoint(t.clientX, t.clientY);
        break;
      }
    }
  };

  const handleJoyTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyTouchIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchIdRef.current) {
        resetJoystick();
        break;
      }
    }
  };

  // --- Portrait Orientation Guard ---
  if (isPortrait) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-6 text-white select-none">
        <div className="flex flex-col items-center gap-3 px-6 py-5 rounded-2xl bg-slate-900/90 border border-white/15 shadow-2xl text-center max-w-xs">
          <svg viewBox="0 0 24 24" className="w-10 h-10 text-amber-400" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="6" y="3" width="12" height="18" rx="2.5" />
            <path d="M10 18h4" />
            <path d="M2 12c0-4 2.2-7.2 5-8.5" strokeDasharray="2 2" />
            <path d="M22 12c0 4-2.2 7.2-5 8.5" strokeDasharray="2 2" />
          </svg>
          <p className="text-sm font-bold tracking-tight">Rotate your device to landscape</p>
          <p className="text-xs text-slate-400">Touch controls and HUD are arranged for horizontal gameplay.</p>
        </div>
      </div>
    );
  }

  return (
    <div
      onTouchStart={handleSwipeTouchStart}
      onTouchMove={handleSwipeTouchMove}
      onTouchEnd={handleSwipeTouchEnd}
      onTouchCancel={handleSwipeTouchEnd}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 w-[100dvw] h-[100dvh] z-20 touch-none select-none flex flex-col justify-between pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.85rem,env(safe-area-inset-left))] pr-[max(0.85rem,env(safe-area-inset-right))]"
    >
      {/* Top Row: Zone + Landmark Teleport (Left) | Minimap + Mute (Right) */}
      <div className="pointer-events-none flex items-start justify-between gap-2 w-full">
        {/* Top Left: Current Campus Zone & Quick Landmark Teleport */}
        <div
          className="pointer-events-auto flex flex-col items-start gap-1.5 max-w-[54vw]"
          onTouchStart={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/65 backdrop-blur-md border border-white/15 shadow-lg">
            <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="text-xs font-bold text-white truncate max-w-[38vw]">
              {state.currentZone}
            </span>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setIsTeleportOpen((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/65 active:bg-slate-800/85 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-slate-100 shadow-lg transition-transform active:scale-95"
            >
              <Crosshair className="w-3.5 h-3.5 text-amber-400" />
              <span>Quick Landmark Teleport</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                  isTeleportOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isTeleportOpen && (
              <div
                onTouchMove={(e) => e.stopPropagation()}
                className="absolute top-full left-0 mt-1.5 w-64 max-h-52 overflow-y-auto touch-pan-y p-1.5 rounded-xl bg-slate-950/92 border border-white/20 shadow-2xl backdrop-blur-xl z-40 flex flex-col gap-1"
              >
                {CVR_LANDMARKS.map((landmark) => (
                  <button
                    key={landmark.name}
                    type="button"
                    onClick={() => {
                      onTeleport(landmark.x, landmark.y, landmark.z);
                      setIsTeleportOpen(false);
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg active:bg-amber-500/20 text-xs font-semibold text-slate-100 flex items-center justify-between"
                  >
                    <span className="truncate">{landmark.name}</span>
                    <span className="text-[10px] font-mono text-amber-400 shrink-0 ml-2">Go</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Top Right: Fullscreen Toggle, Speaker Mute/Unmute & Compact Minimap */}
        <div
          className="pointer-events-auto flex items-start gap-2"
          onTouchStart={(e) => e.stopPropagation()}
        >
          {fullscreenSupported && (
            <button
              type="button"
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              onTouchStart={(e) => {
                e.stopPropagation();
                e.preventDefault();
                fsTouchLockRef.current = true;
                setFsPressed(true);
                toggleMobileFullscreen();
              }}
              onTouchEnd={(e) => {
                e.stopPropagation();
                setFsPressed(false);
              }}
              onTouchCancel={(e) => {
                e.stopPropagation();
                setFsPressed(false);
              }}
              onClick={() => {
                if (fsTouchLockRef.current) {
                  fsTouchLockRef.current = false;
                  return;
                }
                toggleMobileFullscreen();
              }}
              className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border shadow-lg transition-all ${
                fsPressed ? 'scale-90 bg-white/30' : 'bg-slate-950/60'
              } ${isFullscreen ? 'border-emerald-400/60' : 'border-white/25'}`}
            >
              <FullscreenIcon isFullscreen={isFullscreen} />
            </button>
          )}

          <button
            type="button"
            aria-label={isMuted ? 'Unmute Audio' : 'Mute Audio'}
            onTouchStart={(e) => {
              e.stopPropagation();
              e.preventDefault();
              muteTouchLockRef.current = true;
              setMutePressed(true);
              onUpdateAudio({ muted: !isMuted });
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              setMutePressed(false);
            }}
            onTouchCancel={(e) => {
              e.stopPropagation();
              setMutePressed(false);
            }}
            onClick={() => {
              if (muteTouchLockRef.current) {
                muteTouchLockRef.current = false;
                return;
              }
              onUpdateAudio({ muted: !isMuted });
            }}
            className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border shadow-lg transition-all ${
              mutePressed ? 'scale-90 bg-white/30' : 'bg-slate-950/60'
            } ${isMuted ? 'border-rose-400/60' : 'border-white/25'}`}
          >
            <SpeakerIcon muted={isMuted} />
          </button>

          <button
            type="button"
            aria-label="Toggle Minimap Size"
            onClick={() => setIsMinimapExpanded((v) => !v)}
            className="rounded-xl overflow-hidden bg-slate-950/75 border border-white/20 shadow-xl backdrop-blur-md p-0.5 transition-all"
          >
            <canvas
              ref={minimapRef}
              width={isMinimapExpanded ? 152 : 102}
              height={isMinimapExpanded ? 152 : 102}
              className="rounded-lg block"
            />
          </button>
        </div>
      </div>

      {/* Bottom Row: Zoom + Virtual 360 Joystick (Left) | PUBG Circular Silhouette Buttons (Right) */}
      <div className="pointer-events-none flex items-end justify-between w-full">
        {/* Bottom Left: Compact Camera Zoom Control above 360° Smooth Movement Joystick */}
        <div className="flex flex-col items-start gap-2">
          <div
            role="group"
            aria-label="Camera Zoom"
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            className="pointer-events-auto flex items-center gap-1 px-1.5 py-1 rounded-full bg-slate-950/60 backdrop-blur-md border border-white/20 shadow-lg touch-none"
          >
            <button
              type="button"
              aria-label="Zoom Out"
              disabled={zoomLevel >= 5}
              onTouchStart={(e) => {
                e.stopPropagation();
                e.preventDefault();
                zoomTouchLockRef.current = true;
                applyZoomDelta(1);
              }}
              onClick={() => {
                if (zoomTouchLockRef.current) {
                  zoomTouchLockRef.current = false;
                  return;
                }
                applyZoomDelta(1);
              }}
              className="w-8 h-8 rounded-full flex items-center justify-center text-white text-base font-bold bg-white/10 active:scale-90 active:bg-white/25 disabled:opacity-30 disabled:active:scale-100 transition-all touch-none"
            >
              −
            </button>
            <span
              data-testid="mobile-zoom-level"
              className="px-1.5 text-[11px] font-mono font-bold text-white tabular-nums min-w-[2.1rem] text-center"
            >
              {zoomLevel}/5
            </span>
            <button
              type="button"
              aria-label="Zoom In"
              disabled={zoomLevel <= 1}
              onTouchStart={(e) => {
                e.stopPropagation();
                e.preventDefault();
                zoomTouchLockRef.current = true;
                applyZoomDelta(-1);
              }}
              onClick={() => {
                if (zoomTouchLockRef.current) {
                  zoomTouchLockRef.current = false;
                  return;
                }
                applyZoomDelta(-1);
              }}
              className="w-8 h-8 rounded-full flex items-center justify-center text-white text-base font-bold bg-white/10 active:scale-90 active:bg-white/25 disabled:opacity-30 disabled:active:scale-100 transition-all touch-none"
            >
              +
            </button>
          </div>

          <div
            ref={joystickBaseRef}
            aria-label="Movement Joystick"
          onTouchStart={handleJoyTouchStart}
          onTouchMove={handleJoyTouchMove}
          onTouchEnd={handleJoyTouchEnd}
          onTouchCancel={handleJoyTouchEnd}
          className="pointer-events-auto relative w-32 h-32 rounded-full bg-slate-950/45 border-2 border-white/25 backdrop-blur-sm shadow-2xl flex items-center justify-center touch-none"
        >
          <div className="w-20 h-20 rounded-full border border-white/10 pointer-events-none" />
          <div
            style={{
              transform: `translate(${joyOffset.x}px, ${joyOffset.y}px)`,
            }}
            className={`absolute w-14 h-14 rounded-full border-2 shadow-lg pointer-events-none transition-colors ${
              Math.hypot(joyOffset.x, joyOffset.y) > 4
                ? 'bg-white/40 border-amber-300'
                : 'bg-white/25 border-white/60'
            }`}
          />
          </div>
        </div>

        {/* Bottom Right: PUBG-Style Translucent Circular Silhouette Controls (no inner text) */}
        <div
          className="pointer-events-auto relative w-44 h-36 flex items-end justify-end touch-none"
          onTouchStart={(e) => e.stopPropagation()}
        >
          {/* Run Toggle Button (top-right above Jump) */}
          <button
            type="button"
            aria-label="Toggle Run"
            onTouchStart={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setRunPressed(true);
              setIsSprinting((prev) => {
                const next = !prev;
                mobileInput?.setSprint(next);
                return next;
              });
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              setRunPressed(false);
            }}
            onTouchCancel={(e) => {
              e.stopPropagation();
              setRunPressed(false);
            }}
            className={`absolute top-0 right-2 w-14 h-14 rounded-full flex items-center justify-center backdrop-blur-md border-2 shadow-xl transition-transform touch-none ${
              runPressed ? 'scale-90 bg-white/35' : 'bg-slate-950/50'
            } ${
              isSprinting
                ? 'border-amber-400 ring-2 ring-amber-400/40 bg-amber-500/25'
                : 'border-white/30'
            }`}
          >
            <RunSilhouetteIcon active={isSprinting} />
          </button>

          {/* Contextual Action Button (left of Jump) */}
          <button
            type="button"
            aria-label="Contextual Action"
            onTouchStart={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setCtxPressed(true);
              mobileInput?.triggerContextAction();
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              setCtxPressed(false);
            }}
            onTouchCancel={(e) => {
              e.stopPropagation();
              setCtxPressed(false);
            }}
            className={`absolute bottom-2 right-24 w-14 h-14 rounded-full flex items-center justify-center backdrop-blur-md border-2 shadow-xl transition-transform touch-none ${
              ctxPressed ? 'scale-90 bg-white/35' : 'bg-slate-950/50'
            } ${
              state.vehicleInteraction
                ? 'border-emerald-400/80 ring-2 ring-emerald-400/35'
                : 'border-white/30'
            }`}
          >
            <ContextSilhouetteIcon
              hasVehicle={Boolean(state.vehicleInteraction)}
              isDriving={Boolean(state.vehicleInteraction?.isDriving)}
            />
          </button>

          {/* Primary Jump / Vault Button (bottom-right) */}
          <button
            type="button"
            aria-label="Jump"
            onTouchStart={(e) => {
              e.stopPropagation();
              e.preventDefault();
              if (jumpTouchIdRef.current !== null) return;
              const t = e.changedTouches[0];
              if (t) jumpTouchIdRef.current = t.identifier;
              setJumpPressed(true);
              mobileInput?.setJump(true);
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              for (let i = 0; i < e.changedTouches.length; i++) {
                if (e.changedTouches[i].identifier === jumpTouchIdRef.current) {
                  jumpTouchIdRef.current = null;
                  setJumpPressed(false);
                  mobileInput?.setJump(false);
                  break;
                }
              }
            }}
            onTouchCancel={(e) => {
              e.stopPropagation();
              jumpTouchIdRef.current = null;
              setJumpPressed(false);
              mobileInput?.setJump(false);
            }}
            className={`absolute bottom-1 right-1 w-16 h-16 rounded-full flex items-center justify-center backdrop-blur-md border-2 shadow-2xl transition-transform touch-none ${
              jumpPressed
                ? 'scale-90 bg-white/35 border-white'
                : 'bg-slate-950/55 border-white/35'
            }`}
          >
            <JumpSilhouetteIcon />
          </button>
        </div>
      </div>
    </div>
  );
};
