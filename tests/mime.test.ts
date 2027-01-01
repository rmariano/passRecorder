import { describe, expect, it } from 'vitest';
import { extensionForMime, formatUtcStart, pickRecordingFormat, recordingFilename } from '../src/mime';
import { withUtcStart, type SavedRecording } from '../src/storage';

describe('pickRecordingFormat', () => {
  it('prefers MP4/AAC when the browser supports it', () => {
    const format = pickRecordingFormat((mime) => mime === 'audio/mp4' || mime.startsWith('audio/webm'));
    expect(format.mimeType).toBe('audio/mp4');
    expect(format.extension).toBe('m4a');
  });

  it('falls back to WebM when MP4 is unavailable', () => {
    const format = pickRecordingFormat((mime) => mime === 'audio/webm;codecs=opus');
    expect(format.mimeType).toBe('audio/webm;codecs=opus');
    expect(format.extension).toBe('webm');
  });

  it('uses the browser default when no candidate is supported', () => {
    const format = pickRecordingFormat(() => false);
    expect(format.mimeType).toBe('');
    expect(format.extension).toBe('mp4');
  });
});

describe('extensionForMime', () => {
  it('maps MP4 audio types to m4a', () => {
    expect(extensionForMime('audio/mp4')).toBe('m4a');
    expect(extensionForMime('audio/mp4;codecs=mp4a.40.2')).toBe('m4a');
  });

  it('maps Android Chrome WebM recordings to webm', () => {
    expect(extensionForMime('audio/webm;codecs=opus')).toBe('webm');
  });
});

describe('recordingFilename', () => {
  it('builds a UTC start timestamp filename', () => {
    const name = recordingFilename(new Date(Date.UTC(2027, 0, 1, 20, 33, 7)), 'm4a');
    expect(name).toBe('pass-20270101-203307.m4a');
  });
});

describe('formatUtcStart', () => {
  it('formats the start instant in UTC', () => {
    expect(formatUtcStart(Date.UTC(2027, 0, 1, 20, 33, 7))).toBe('2027-01-01 20:33:07 UTC');
  });
});

describe('withUtcStart', () => {
  it('rewrites a stop-time recording to the UTC start stamp', () => {
    const stopAt = Date.UTC(2027, 0, 1, 20, 43, 7);
    const durationMs = 10 * 60 * 1000;
    const legacy: SavedRecording = {
      id: 'legacy',
      createdAt: stopAt,
      durationMs,
      mimeType: 'audio/mp4',
      filename: 'pass-20270101-214307.m4a',
      size: 12,
      blob: new Blob(['x']),
    };

    const migrated = withUtcStart(legacy);
    expect(migrated.startedAt).toBe(Date.UTC(2027, 0, 1, 20, 33, 7));
    expect(migrated.createdAt).toBe(migrated.startedAt);
    expect(migrated.filename).toBe('pass-20270101-203307.m4a');
  });

  it('leaves an already migrated recording unchanged', () => {
    const startedAt = Date.UTC(2027, 0, 1, 20, 33, 7);
    const current: SavedRecording = {
      id: 'current',
      createdAt: startedAt,
      startedAt,
      durationMs: 10 * 60 * 1000,
      mimeType: 'audio/mp4',
      filename: 'pass-20270101-203307.m4a',
      size: 12,
      blob: new Blob(['x']),
    };

    expect(withUtcStart(current)).toBe(current);
  });
});
