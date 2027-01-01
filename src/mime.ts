export interface RecordingFormat {
  mimeType: string;
  extension: string;
  label: string;
}

export const RECORDING_FORMATS: RecordingFormat[] = [
  { mimeType: 'audio/mp4', extension: 'm4a', label: 'MP4 / AAC' },
  { mimeType: 'audio/mp4;codecs=mp4a.40.2', extension: 'm4a', label: 'MP4 / AAC' },
  { mimeType: 'audio/aac', extension: 'aac', label: 'AAC' },
  { mimeType: 'audio/webm;codecs=opus', extension: 'webm', label: 'WebM / Opus' },
  { mimeType: 'audio/webm', extension: 'webm', label: 'WebM' },
  { mimeType: 'audio/ogg;codecs=opus', extension: 'ogg', label: 'Ogg / Opus' },
];

export function pickRecordingFormat(
  isTypeSupported: (mimeType: string) => boolean = (mimeType) =>
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mimeType),
): RecordingFormat {
  for (const candidate of RECORDING_FORMATS) {
    if (isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }

  return { mimeType: '', extension: 'mp4', label: 'Browser default' };
}

export function extensionForMime(mimeType: string): string {
  const normalized = mimeType.toLowerCase();
  if (normalized.includes('mp4') || normalized.includes('aac') || normalized.includes('m4a')) {
    return 'm4a';
  }
  if (normalized.includes('webm')) return 'webm';
  if (normalized.includes('ogg')) return 'ogg';
  if (normalized.includes('wav')) return 'wav';
  return 'mp4';
}

export function recordingFilename(date: Date, extension: string): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    '-',
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
  ].join('');
  return `pass-${stamp}.${extension}`;
}

export function formatUtcStart(timestampMs: number): string {
  const date = new Date(timestampMs);
  const pad = (value: number) => String(value).padStart(2, '0');
  return [
    date.getUTCFullYear(),
    '-',
    pad(date.getUTCMonth() + 1),
    '-',
    pad(date.getUTCDate()),
    ' ',
    pad(date.getUTCHours()),
    ':',
    pad(date.getUTCMinutes()),
    ':',
    pad(date.getUTCSeconds()),
    ' UTC',
  ].join('');
}
