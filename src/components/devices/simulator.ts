import { isWebBluetoothAvailable } from '../../ble/ftms';

const DEV_KEY = 'cyclingquest.dev';

/**
 * The simulated devices are for development, and for trying the app without Bluetooth. Riders with Bluetooth don't see
 * them unless the page was opened once with `?dev` (`?dev=0` turns it off again).
 */
export function simulatorAllowed(): boolean {
  if (import.meta.env.DEV || !isWebBluetoothAvailable()) return true;
  try {
    const q = new URLSearchParams(location.search).get('dev');
    if (q != null) {
      if (q === '0') localStorage.removeItem(DEV_KEY);
      else localStorage.setItem(DEV_KEY, '1');
    }
    return localStorage.getItem(DEV_KEY) === '1';
  } catch {
    return false;
  }
}
