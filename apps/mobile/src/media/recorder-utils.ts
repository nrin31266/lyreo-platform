export const MAX_RECORDING_BYTES = 8 * 1024 * 1024;
export const DEFAULT_MAX_RECORDING_SECONDS = 60;
export const METERING_WAVEFORM_BARS = 24;

export type RecordingValidationReason = 'missing' | 'empty' | 'tooLarge';

export type RecordingValidationResult = {
  valid: boolean;
  reason?: RecordingValidationReason;
  sizeBytes: number;
  maxBytes: number;
};

export type AudioMultipartFilePart = {
  uri: string;
  name: string;
  type: 'audio/mp4';
  bytes: () => Promise<Uint8Array>;
};

export function validateRecordingSize(
  uri: string | null | undefined,
  sizeBytes: number | null | undefined,
  maxBytes: number = MAX_RECORDING_BYTES,
): RecordingValidationResult {
  if (!uri || !uri.trim()) {
    return { valid: false, reason: 'missing', sizeBytes: 0, maxBytes };
  }
  const normalizedSize = typeof sizeBytes === 'number' && Number.isFinite(sizeBytes)
    ? Math.max(0, sizeBytes)
    : 0;
  if (normalizedSize <= 0) {
    return { valid: false, reason: 'empty', sizeBytes: 0, maxBytes };
  }
  if (normalizedSize > maxBytes) {
    return { valid: false, reason: 'tooLarge', sizeBytes: normalizedSize, maxBytes };
  }
  return { valid: true, sizeBytes: normalizedSize, maxBytes };
}

export type ValidateRecordingFileOptions = {
  maxBytes?: number;
  getFileSize?: (uri: string) => Promise<number>;
};

export async function validateRecordingFile(
  uri: string | null | undefined,
  options: ValidateRecordingFileOptions = {},
): Promise<RecordingValidationResult> {
  const maxBytes = options.maxBytes ?? MAX_RECORDING_BYTES;
  if (!uri || !uri.trim()) {
    return { valid: false, reason: 'missing', sizeBytes: 0, maxBytes };
  }

  let sizeBytes = 0;
  if (options.getFileSize) {
    sizeBytes = await options.getFileSize(uri);
  } else {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('expo-file-system') as typeof import('expo-file-system');
    const file = new fs.File(uri);
    sizeBytes = file.exists ? file.size : 0;
  }

  return validateRecordingSize(uri, sizeBytes, maxBytes);
}

/**
 * Builds an upload part compatible with both React Native's FormData and Expo SDK 55's
 * `expo/fetch` (`convertFormDataAsync` requires `Blob` or an object exposing `bytes()`).
 */
export function createAudioMultipartPart(
  uri: string,
  readBytes?: (fileUri: string) => Promise<Uint8Array>,
): AudioMultipartFilePart {
  return {
    uri,
    name: 'recording.m4a',
    type: 'audio/mp4',
    bytes: async () => {
      if (readBytes) {
        return readBytes(uri);
      }
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('expo-file-system') as typeof import('expo-file-system');
      const file = new fs.File(uri);
      return file.bytes();
    },
  };
}

/**
 * Returns a factory that produces a fresh FormData on every call so 401 token
 * refresh retries never reuse a consumed multipart stream.
 */
export function createAudioFormDataFactory(
  uri: string,
  partName: string = 'audio',
  options?: { readBytes?: (fileUri: string) => Promise<Uint8Array> },
): () => FormData {
  return () => {
    const formData = new FormData();
    const part = createAudioMultipartPart(uri, options?.readBytes);
    formData.append(partName, part as unknown as Blob);
    return formData;
  };
}

/**
 * Normalizes expo-audio dBFS metering (-60 dB..0 dB) into a 0.08..1.0 bar height.
 */
export function normalizeMeteringLevel(meteringDb?: number): number {
  if (typeof meteringDb !== 'number' || !Number.isFinite(meteringDb)) {
    return 0.08;
  }
  const minDb = -60;
  const maxDb = 0;
  const clamped = Math.min(maxDb, Math.max(minDb, meteringDb));
  const normalized = (clamped - minDb) / (maxDb - minDb);
  return Math.max(0.08, Math.min(1, normalized));
}

export function appendMeteringSample(
  previous: number[],
  meteringDb?: number,
  maxBars: number = METERING_WAVEFORM_BARS,
): number[] {
  const level = normalizeMeteringLevel(meteringDb);
  const next = [...previous, level];
  if (next.length > maxBars) {
    return next.slice(next.length - maxBars);
  }
  return next;
}
