import { GameEngine } from './GameEngine';

/**
 * Isolated mobile touch input adapter feeding PlayerController, ThirdPersonCamera,
 * and contextual interactions without modifying desktop keyboard/mouse listeners.
 */
export class MobileInputAdapter {
  private engine: GameEngine;
  private onBlurBound: () => void;
  private onVisibilityChangeBound: () => void;

  constructor(engine: GameEngine) {
    this.engine = engine;
    this.onBlurBound = () => this.resetAll();
    this.onVisibilityChangeBound = () => {
      if (document.hidden) {
        this.resetAll();
      }
    };
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
  }

  public setMoveStick(right: number, forward: number): void {
    const mi = this.engine.player?.mobileInput;
    if (!mi) return;
    const len = Math.hypot(right, forward);
    if (len > 1.0) {
      mi.right = right / len;
      mi.forward = forward / len;
    } else {
      mi.right = right;
      mi.forward = forward;
    }
  }

  public setSprint(sprinting: boolean): void {
    const mi = this.engine.player?.mobileInput;
    if (!mi) return;
    mi.sprint = sprinting;
  }

  public setJump(jumping: boolean): void {
    const mi = this.engine.player?.mobileInput;
    if (!mi) return;
    mi.jump = jumping;
  }

  public triggerContextAction(): void {
    this.engine.triggerContextAction();
  }

  public rotateCamera(deltaX: number, deltaY: number): void {
    this.engine.cameraController?.rotateByDelta(deltaX, deltaY, 0.0048);
  }

  public getCameraZoomLevel(): number {
    return this.engine.cameraController?.getMobileZoomLevel() ?? 3;
  }

  public setCameraZoomLevel(level: number): number {
    return this.engine.cameraController?.setMobileZoomLevel(level) ?? 3;
  }

  public resetAll(): void {
    this.engine.resetAllMobileInputs();
  }

  public dispose(): void {
    this.resetAll();
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
  }
}
