/**
 * Web Bluetooth compatibility helpers. iOS Web Bluetooth browsers (Bluefy, the WebBLE Safari extension) and older
 * Chrome builds don't all implement the newer write methods or every requestDevice filter, so fall back gracefully.
 */

type Char = BluetoothRemoteGATTCharacteristic & {
  writeValueWithResponse?: (v: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (v: BufferSource) => Promise<void>;
  writeValue?: (v: BufferSource) => Promise<void>;
};

/** give up connecting to a device after this long: the browser itself may wait forever for one that's switched off */
const CONNECT_TIMEOUT_MS = 20_000;

/** Connect to a device, or say it can't be reached. */
export async function connectGatt(device: BluetoothDevice): Promise<BluetoothRemoteGATTServer> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      device.gatt?.disconnect(); // stops the attempt
      reject(new Error(`Couldn't reach ${device.name ?? 'the device'}. Check that it's switched on, close by, and not connected to another app.`));
    }, CONNECT_TIMEOUT_MS);
  });
  try {
    return await Promise.race([device.gatt!.connect(), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Write with response if possible; falls back to the older writeValue(). */
export async function writeWithResponse(c: BluetoothRemoteGATTCharacteristic, bytes: BufferSource): Promise<void> {
  const ch = c as Char;
  if (typeof ch.writeValueWithResponse === 'function') return ch.writeValueWithResponse(bytes);
  if (typeof ch.writeValue === 'function') return ch.writeValue(bytes);
  throw new Error('This browser cannot write to Bluetooth devices.');
}

/** Write without response if possible; falls back to the older writeValue(). */
export async function writeWithoutResponse(c: BluetoothRemoteGATTCharacteristic, bytes: BufferSource): Promise<void> {
  const ch = c as Char;
  if (typeof ch.writeValueWithoutResponse === 'function') return ch.writeValueWithoutResponse(bytes);
  if (typeof ch.writeValue === 'function') return ch.writeValue(bytes);
  throw new Error('This browser cannot write to Bluetooth devices.');
}

/**
 * requestDevice, retrying with simpler filters if the browser rejects one it doesn't support (e.g. manufacturerData).
 * Each entry of `attempts` is tried in order until one isn't a TypeError.
 */
export async function requestDeviceCompat(attempts: RequestDeviceOptions[]): Promise<BluetoothDevice> {
  let last: unknown;
  for (const opts of attempts) {
    try {
      return await navigator.bluetooth.requestDevice(opts);
    } catch (e) {
      last = e;
      // NotFoundError = user cancelled / nothing chosen: don't re-prompt.
      if (!(e instanceof TypeError)) throw e;
    }
  }
  throw last;
}
