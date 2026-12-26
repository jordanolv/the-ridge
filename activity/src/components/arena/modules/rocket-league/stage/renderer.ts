import type { KickoffSide } from '../../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import type { PilotView } from '../pilot';
import type { PreparedReplay } from '../replay-model';

export const CAMERA_MODES = ['broadcast', 'ball', 'car'] as const;
export type CameraMode = (typeof CAMERA_MODES)[number];

export const CAMERA_LABELS: Record<CameraMode, string> = { broadcast: 'Retransmission', ball: 'Ballcam', car: 'Carcam' };

export interface StageView {
  camera: CameraMode;
  focus: KickoffSide;
}

export interface StageInput {
  container: HTMLElement;
  prepared: PreparedReplay;
  players: Record<KickoffSide, PilotView>;
  view: () => StageView;
  onLost?: () => void;
}

export interface ReplayRenderer {
  render(t: number, dt: number): void;
  dispose(): void;
}
