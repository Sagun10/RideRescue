import type { DeviceConnectionState, Esp32TelemetryPacket } from '../types/models';

/**
 * ESP32 Hardware Integration Layer
 * Expected JSON frame from ESP32 (MPU6050/BMI160 IMU + NEO-6M GPS) over Web Serial / HTTPS Cloud Function:
 * {
 *   "deviceId": "RR-ESP32-1042",
 *   "accelX": 0.12, "accelY": -0.04, "accelZ": 0.98,
 *   "gyroX": 1.4, "gyroY": -0.8, "gyroZ": 0.2,
 *   "accidentVerified": false,
 *   "lat": 12.971598, "lng": 77.594566,
 *   "timestampIso": "2026-12-18T08:00:00.000Z"
 * }
 */

export const ESP32_FIRMWARE_PROTOCOL_VERSION = 'RR-IMU-v1.0';
export const ESP32_FALL_G_THRESHOLD = 3.2;
export const ESP32_FALL_GYRO_THRESHOLD_DPS = 240;

export function createInitialDeviceState(linkedDeviceId = ''): DeviceConnectionState {
  return {
    status: linkedDeviceId ? 'awaiting_hardware' : 'disconnected',
    deviceId: linkedDeviceId,
    transport: 'none',
    firmwareProtocolVersion: ESP32_FIRMWARE_PROTOCOL_VERSION,
    lastPacketAt: null,
    lastPacket: null,
    error: null,
  };
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function parseEsp32TelemetryPacket(rawJson: string): Esp32TelemetryPacket | null {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed.deviceId !== 'string' || parsed.deviceId.trim().length === 0) {
      return null;
    }

    const ax = Number(parsed.accelX ?? 0);
    const ay = Number(parsed.accelY ?? 0);
    const az = Number(parsed.accelZ ?? 0);
    const gx = Number(parsed.gyroX ?? 0);
    const gy = Number(parsed.gyroY ?? 0);
    const gz = Number(parsed.gyroZ ?? 0);

    if ([ax, ay, az, gx, gy, gz].some((v) => !Number.isFinite(v))) {
      return null;
    }

    const accelMagnitudeG =
      typeof parsed.accelMagnitudeG === 'number' && Number.isFinite(parsed.accelMagnitudeG)
        ? parsed.accelMagnitudeG
        : Math.round(Math.sqrt(ax * ax + ay * ay + az * az) * 100) / 100;

    const gyroPeakDps =
      typeof parsed.gyroPeakDps === 'number' && Number.isFinite(parsed.gyroPeakDps)
        ? parsed.gyroPeakDps
        : Math.round(Math.max(Math.abs(gx), Math.abs(gy), Math.abs(gz)) * 10) / 10;

    const lat =
      typeof parsed.lat === 'number' && Number.isFinite(parsed.lat) ? parsed.lat : null;
    const lng =
      typeof parsed.lng === 'number' && Number.isFinite(parsed.lng) ? parsed.lng : null;

    return {
      deviceId: parsed.deviceId.trim().slice(0, 64),
      accelX: ax,
      accelY: ay,
      accelZ: az,
      accelMagnitudeG,
      gyroX: gx,
      gyroY: gy,
      gyroZ: gz,
      gyroPeakDps,
      accidentVerified: Boolean(parsed.accidentVerified),
      lat,
      lng,
      timestampIso:
        typeof parsed.timestampIso === 'string'
          ? parsed.timestampIso
          : new Date().toISOString(),
      isSimulatedTestPacket: false,
    };
  } catch {
    return null;
  }
}

interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
}

/**
 * Connects to a physical ESP32 microcontroller over USB Web Serial (115200 baud)
 * and parses newline-delimited JSON IMU+GPS packets.
 */
export async function connectEsp32WebSerial(
  onPacket: (packet: Esp32TelemetryPacket) => void,
  onError: (message: string) => void
): Promise<() => Promise<void>> {
  if (!isWebSerialSupported()) {
    throw new Error(
      'Web Serial API is unavailable in this browser. Use a Chromium desktop browser over HTTPS to link a physical ESP32 over USB.'
    );
  }

  const navSerial = (
    navigator as unknown as {
      serial: { requestPort: () => Promise<SerialPortLike> };
    }
  ).serial;

  const port = await navSerial.requestPort();
  await port.open({ baudRate: 115200 });

  let keepReading = true;
  const decoder = new TextDecoderStream();
  let reader: ReadableStreamDefaultReader<string> | null = null;

  const readLoop = async () => {
    if (!port.readable) return;
    const inputDone = port.readable.pipeTo(
      decoder.writable as unknown as WritableStream<Uint8Array>
    );
    reader = decoder.readable.getReader();
    let buffer = '';

    try {
      while (keepReading) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          buffer += value;
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const packet = parseEsp32TelemetryPacket(trimmed);
            if (packet) {
              onPacket(packet);
            }
          }
        }
      }
    } catch (err) {
      if (keepReading) {
        onError(err instanceof Error ? err.message : 'ESP32 serial stream interrupted.');
      }
    } finally {
      await inputDone.catch(() => {});
    }
  };

  void readLoop();

  return async () => {
    keepReading = false;
    try {
      await reader?.cancel();
      await port.close();
    } catch {
      // Ignore close cleanup errors
    }
  };
}

/**
 * Generates an explicitly marked SOFTWARE TEST packet for workflow verification only.
 * Never represents real ESP32 hardware sensor readings.
 */
export function createSimulatedTestPacket(
  deviceId: string,
  lat: number | null,
  lng: number | null
): Esp32TelemetryPacket {
  return {
    deviceId: deviceId || 'DEMO-ESP32-TEST',
    accelX: 3.45,
    accelY: -1.82,
    accelZ: 0.42,
    accelMagnitudeG: 3.92,
    gyroX: 285.4,
    gyroY: -194.2,
    gyroZ: 142.8,
    gyroPeakDps: 285.4,
    accidentVerified: true,
    lat,
    lng,
    timestampIso: new Date().toISOString(),
    isSimulatedTestPacket: true,
  };
}

export const ESP32_CLOUD_WEBHOOK_CONTRACT = {
  endpointPath: '/ingestEsp32Telemetry (Firebase Cloud Function)',
  method: 'POST',
  authHeader: 'Authorization: Bearer <AppCheck_or_Device_Token>',
  samplePayload: {
    deviceId: 'RR-ESP32-UNIT-01',
    accelX: 0.08,
    accelY: 0.02,
    accelZ: 0.99,
    gyroX: 0.5,
    gyroY: -0.3,
    gyroZ: 0.1,
    accidentVerified: false,
    lat: 0,
    lng: 0,
    timestampIso: 'YYYY-MM-DDTHH:mm:ss.sssZ',
  },
};
