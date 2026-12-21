/** The ride view's cameras: what they're called, and changing to the next. */
import { CAMERA_MODES, type CameraMode } from '../../settings';
import { useGame } from '../../store/gameStore';

export const CAMERA_NAMES: Record<CameraMode, string> = { flow: 'Flow', low: 'Low', chase: 'Chase', heli: 'Helicopter', diorama: 'Diorama' };

/** On to the next camera, and remember it. */
export function nextCamera() {
  const { profile, updateProfile } = useGame.getState();
  const cam = profile.settings.camera;
  updateProfile({ settings: { ...profile.settings, camera: CAMERA_MODES[(CAMERA_MODES.indexOf(cam) + 1) % CAMERA_MODES.length] } });
}
