import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GameEngine } from './game/GameEngine';
import { MobileInputAdapter } from './game/MobileInputAdapter';
import { SandboxHUD } from './components/SandboxHUD';
import { MobileHUD } from './components/MobileHUD';
import { CharacterSelectModal } from './components/CharacterSelectModal';
import { useMobileViewport, detectMobileViewport } from './utils/mobileDetect';
import { requestImmersiveMobileFullscreen } from './utils/mobileFullscreen';
import { GameState, CharacterPreset, CHARACTER_PRESETS, AudioSettingsState } from './types/game';
import { Loader2 } from 'lucide-react';

const INITIAL_GAME_STATE: GameState = {
  fps: 60,
  currentZone: 'Main Entrance Gate & Bus Bay',
  zoneDescription: 'Sandstone Monument, CVR Medallion, Wrought-Iron Gates & North Bus Bay',
  playerPosition: { x: 25.0, y: 1.0, z: -184.0 },
  playerRotationY: 0,
  playerSpeed: 0,
  isSprinting: false,
  isGrounded: true,
  isPointerLocked: false,
  activeCharacterId: 'remy',
  activeCharacterName: 'Remy',
};

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const mobileInputRef = useRef<MobileInputAdapter | null>(null);
  const { isMobile, isPortrait } = useMobileViewport();
  const [gameState, setGameState] = useState<GameState>(INITIAL_GAME_STATE);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const [isHudVisible, setIsHudVisible] = useState(true);
  const [isCharacterModalOpen, setIsCharacterModalOpen] = useState(true);
  const [isInitialLaunch, setIsInitialLaunch] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') {
        setIsHudVisible((v) => !v);
      }
      if (e.code === 'KeyC') {
        setIsCharacterModalOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    (window as unknown as { __toggleHUD?: (show?: boolean) => void }).__toggleHUD = (show?: boolean) => {
      setIsHudVisible((prev) => (show !== undefined ? show : !prev));
    };

    (window as unknown as { __openCharacterModal?: (open?: boolean) => void }).__openCharacterModal = (open?: boolean) => {
      setIsCharacterModalOpen(open !== undefined ? open : true);
    };

    (window as unknown as { __selectCharacter?: (presetIdOrUrl: string) => Promise<void> }).__selectCharacter = async (
      presetIdOrUrl: string
    ) => {
      if (engineRef.current) {
        await engineRef.current.selectCharacter(presetIdOrUrl);
      }
    };

    const engine = new GameEngine(canvas);
    engineRef.current = engine;
    const mobileAdapter = new MobileInputAdapter(engine);
    mobileInputRef.current = mobileAdapter;

    const setupEngine = async () => {
      try {
        await engine.init();
        if (!isMounted) {
          engine.dispose();
          return;
        }

        engine.onStateUpdate((newState) => {
          if (isMounted) {
            setGameState(newState);
          }
        });

        engine.start();
        engine.setTouchMode(detectMobileViewport().isMobile);
        setIsLoading(false);
        (window as unknown as { __gameEngine?: GameEngine }).__gameEngine = engine;

        // Expose debug camera positioning helper for verification views
        (window as unknown as { __setCameraView?: unknown }).__setCameraView = (
          camTheta: number,
          camPhi: number,
          camDistance: number,
          playerPos?: { x: number; y: number; z: number; facingAngle?: number }
        ) => {
          if (playerPos) {
            engine.teleportPlayer(playerPos.x, playerPos.y, playerPos.z, playerPos.facingAngle);
            const target = { x: playerPos.x, y: playerPos.y + 0.15, z: playerPos.z };
            engine.cameraController.snapView(camTheta, camPhi, camDistance, target);
          }
        };
      } catch (err: unknown) {
        console.error('Failed to initialize CVR Campus 3D Sandbox:', err);
        if (isMounted) {
          setLoadingError(err instanceof Error ? err.message : String(err));
          setIsLoading(false);
        }
      }
    };

    setupEngine();

    return () => {
      isMounted = false;
      window.removeEventListener('keydown', handleKeyDown);
      mobileAdapter.dispose();
      mobileInputRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setTouchMode(isMobile);
  }, [isMobile]);

  const handleResetPosition = useCallback(() => {
    engineRef.current?.resetPlayerPosition();
  }, []);

  const handleRequestPointerLock = useCallback(() => {
    if (isMobile) return;
    engineRef.current?.requestPointerLock();
  }, [isMobile]);

  const handleTeleport = useCallback((x: number, y: number, z: number) => {
    engineRef.current?.teleportPlayer(x, y, z);
  }, []);

  const handleSelectPreset = useCallback(async (preset: CharacterPreset) => {
    if (isMobile) {
      requestImmersiveMobileFullscreen();
    }
    if (engineRef.current) {
      await engineRef.current.selectCharacter(preset);
    }
  }, [isMobile]);

  const handleUploadCustomGlb = useCallback(async (fileUrl: string) => {
    if (engineRef.current) {
      await engineRef.current.selectCharacter(fileUrl);
    }
  }, []);

  const handleCloseCharacterModal = useCallback(() => {
    if (isMobile) {
      requestImmersiveMobileFullscreen();
    }
    setIsCharacterModalOpen(false);
    setIsInitialLaunch(false);
  }, [isMobile]);

  const handleSetRealTime = useCallback(() => {
    engineRef.current?.setRealTimeMode();
  }, []);

  const handlePreviewMinutes = useCallback((totalMinutes: number) => {
    const wrapped = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
    const hours = Math.floor(wrapped / 60);
    const minutes = wrapped % 60;
    engineRef.current?.setTimePreview(hours, minutes, 0);
  }, []);

  const handleToggleAccelerated = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.dayNightCycle.getMode() === 'ACCELERATED') {
      engine.setRealTimeMode();
    } else {
      engine.setAcceleratedDayNight(60);
    }
  }, []);

  const handleUpdateAudio = useCallback(
    (patch: Partial<Pick<AudioSettingsState, 'masterVolume' | 'environmentalVolume' | 'birdVolume' | 'windVolume' | 'footstepVolume' | 'muted'>>) => {
      engineRef.current?.updateAudioSettings(patch);
    },
    []
  );

  return (
    <div className="relative w-full h-full w-[100dvw] h-[100dvh] overflow-hidden bg-slate-950 font-sans select-none">
      {/* 3D WebGL Canvas */}
      <canvas
        ref={canvasRef}
        onClick={isMobile ? undefined : handleRequestPointerLock}
        className={`w-full h-full block outline-none ${
          isMobile ? 'touch-none' : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Loading Overlay */}
      {isLoading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950 text-white z-50">
          <div className="flex flex-col items-center gap-4 p-8 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-2xl backdrop-blur-md">
            <Loader2 className="w-10 h-10 text-amber-400 animate-spin" />
            <div className="text-center">
              <h2 className="text-lg font-bold tracking-tight text-white">
                CVR Campus 3D Sandbox • Milestone 2
              </h2>
              <p className="text-xs text-slate-400 mt-1 font-mono">
                Compiling 380m CVR Campus Map, Signature Gate & Rapier Physics...
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Error Fallback */}
      {loadingError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/95 text-white z-50 p-6">
          <div className="max-w-md p-6 rounded-2xl bg-rose-950/50 border border-rose-800 text-center">
            <h3 className="text-lg font-bold text-rose-300">
              Initialization Failed
            </h3>
            <p className="text-xs text-rose-200 mt-2 font-mono">{loadingError}</p>
          </div>
        </div>
      )}

      {/* Responsive HUD Overlay (Isolated Desktop vs Mobile Landscape HUD) */}
      {!isLoading && !loadingError && isHudVisible && (
        isMobile ? (
          <MobileHUD
            state={gameState}
            isPortrait={isPortrait}
            mobileInput={mobileInputRef.current}
            onTeleport={handleTeleport}
            onUpdateAudio={handleUpdateAudio}
          />
        ) : (
          <SandboxHUD
            state={gameState}
            onResetPosition={handleResetPosition}
            onRequestPointerLock={handleRequestPointerLock}
            onTeleport={handleTeleport}
            onOpenCharacterSelect={() => setIsCharacterModalOpen(true)}
            onSetRealTime={handleSetRealTime}
            onPreviewMinutes={handlePreviewMinutes}
            onToggleAccelerated={handleToggleAccelerated}
            onUpdateAudio={handleUpdateAudio}
          />
        )
      )}

      {/* Interactive Student Character Selector Modal */}
      {!isLoading && !loadingError && (
        <CharacterSelectModal
          isOpen={isCharacterModalOpen}
          activePresetId={gameState.activeCharacterId}
          onSelectPreset={handleSelectPreset}
          onUploadCustomGlb={handleUploadCustomGlb}
          onClose={handleCloseCharacterModal}
          isInitialLaunch={isInitialLaunch}
        />
      )}
    </div>
  );
};

export default App;
