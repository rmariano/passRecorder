import { describe, expect, it } from 'vitest';
import { extensionForMime, pickRecordingFormat, recordingFilename } from '../src/mime';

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
  it('builds a timestamped pass filename', () => {
    const name = recordingFilename(new Date(2027, 0, 1, 1, 33, 7), 'm4a');
    expect(name).toBe('pass-20270101-013307.m4a');
  });
});
