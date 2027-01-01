import './style.css';
import { extensionForMime, formatUtcStart, recordingFilename } from './mime';
import { PassRecorder } from './recorder';
import { downloadRecording, formatBytes, formatDuration, shareRecording } from './share';
import { deleteRecording, listRecordings, saveRecording, type SavedRecording } from './storage';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Missing #app container');

app.innerHTML = `
  <div class="app-shell">
    <header class="app-header">
      <div>
        <p class="eyebrow">Client-side · no upload</p>
        <h1>Pass Recorder</h1>
      </div>
      <span id="format-pill" class="pill">Ready</span>
    </header>

    <section class="recorder-card">
      <div class="timer" id="timer">00:00</div>
      <div class="meter" aria-hidden="true">
        <div id="meter-fill" class="meter-fill"></div>
      </div>
      <p id="status" class="status">Tap Record, allow the microphone, and keep this page open.</p>
      <div class="controls">
        <button id="record-btn" class="record-btn" type="button">Record</button>
        <button id="stop-btn" class="stop-btn" type="button" disabled>Stop</button>
      </div>
      <label class="toggle">
        <input id="radio-mode" type="checkbox" checked />
        <span>Radio mode: disable echo cancel, noise suppression, and auto gain</span>
      </label>
    </section>

    <section class="notes">
      <p>This page runs entirely in Chrome on Android or iPhone. After Stop, the take stays here for playback and can be downloaded. The file is MP4/AAC when the browser supports it, otherwise WebM.</p>
      <p>Phones stop microphone capture if you leave the browser, lock the screen, or switch apps. Keep this screen open for the whole pass.</p>
    </section>

    <section class="library">
      <div class="library-header">
        <h2>Recordings</h2>
        <span id="library-count" class="muted">0 saved</span>
      </div>
      <div id="library-list" class="library-list"></div>
    </section>
  </div>
`;

const recordBtn = document.querySelector<HTMLButtonElement>('#record-btn')!;
const stopBtn = document.querySelector<HTMLButtonElement>('#stop-btn')!;
const timerEl = document.querySelector<HTMLDivElement>('#timer')!;
const meterFill = document.querySelector<HTMLDivElement>('#meter-fill')!;
const statusEl = document.querySelector<HTMLParagraphElement>('#status')!;
const formatPill = document.querySelector<HTMLSpanElement>('#format-pill')!;
const radioMode = document.querySelector<HTMLInputElement>('#radio-mode')!;
const libraryList = document.querySelector<HTMLDivElement>('#library-list')!;
const libraryCount = document.querySelector<HTMLSpanElement>('#library-count')!;

const recorder = new PassRecorder();
const objectUrls = new Map<string, string>();

function setStatus(message: string, kind: 'idle' | 'live' | 'error' = 'idle'): void {
  statusEl.textContent = message;
  statusEl.dataset.kind = kind;
}

function setRecordingUi(recording: boolean): void {
  recordBtn.disabled = recording;
  stopBtn.disabled = !recording;
  recordBtn.classList.toggle('is-live', recording);
  radioMode.disabled = recording;
}

recorder.onChange((snapshot) => {
  timerEl.textContent = formatDuration(snapshot.elapsedMs);
  meterFill.style.width = `${Math.round(snapshot.level * 100)}%`;
  if (snapshot.format) {
    formatPill.textContent = snapshot.format.label;
  }
});

async function refreshLibrary(): Promise<void> {
  const recordings = await listRecordings();
  libraryCount.textContent = `${recordings.length} saved`;

  for (const url of objectUrls.values()) URL.revokeObjectURL(url);
  objectUrls.clear();

  if (recordings.length === 0) {
    libraryList.innerHTML = `<p class="empty">No recordings yet. Stop a take to keep it in this browser.</p>`;
    return;
  }

  libraryList.innerHTML = recordings.map((recording) => cardHtml(recording)).join('');

  for (const recording of recordings) {
    const url = URL.createObjectURL(recording.blob);
    objectUrls.set(recording.id, url);
    const audio = libraryList.querySelector<HTMLAudioElement>(`audio[data-id="${recording.id}"]`);
    if (audio) audio.src = url;
  }
}

function cardHtml(recording: SavedRecording): string {
  const when = formatUtcStart(recording.createdAt);
  return `
    <article class="recording-card" data-id="${recording.id}">
      <div class="recording-meta">
        <strong>${recording.filename}</strong>
        <span>${when} · ${formatDuration(recording.durationMs)} · ${formatBytes(recording.size)}</span>
      </div>
      <audio data-id="${recording.id}" controls playsinline preload="metadata"></audio>
      <div class="recording-actions">
        <button type="button" class="btn" data-action="download" data-id="${recording.id}">Download</button>
        <button type="button" class="btn" data-action="share" data-id="${recording.id}">Share</button>
        <button type="button" class="btn btn-danger" data-action="delete" data-id="${recording.id}">Delete</button>
      </div>
    </article>
  `;
}

recordBtn.addEventListener('click', async () => {
  recorder.setRadioMode(radioMode.checked);
  setRecordingUi(true);
  setStatus('Starting microphone…', 'live');
  try {
    await recorder.start();
    setStatus('Recording. Keep this page open until the pass ends.', 'live');
  } catch (error) {
    setRecordingUi(false);
    const message = error instanceof Error ? error.message : 'Could not start recording.';
    setStatus(message, 'error');
  }
});

stopBtn.addEventListener('click', async () => {
  stopBtn.disabled = true;
  setStatus('Saving recording…', 'live');
  try {
    const finished = await recorder.stop();
    const createdAt = finished.startedAt;
    const extension = extensionForMime(finished.mimeType) || finished.format.extension;
    const filename = recordingFilename(new Date(createdAt), extension);
    const saved: SavedRecording = {
      id: crypto.randomUUID(),
      createdAt,
      startedAt: createdAt,
      durationMs: finished.durationMs,
      mimeType: finished.mimeType,
      filename,
      size: finished.blob.size,
      blob: finished.blob,
    };
    await saveRecording(saved);
    await refreshLibrary();
    setRecordingUi(false);
    timerEl.textContent = '00:00';
    meterFill.style.width = '0%';
    setStatus(`Saved ${filename} in this browser. Tap Download to keep a file.`);
  } catch (error) {
    setRecordingUi(false);
    setStatus(error instanceof Error ? error.message : 'Could not save the recording.', 'error');
  }
});

libraryList.addEventListener('click', async (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
  if (!button) return;
  const id = button.dataset.id;
  const action = button.dataset.action;
  if (!id || !action) return;

  const recordings = await listRecordings();
  const recording = recordings.find((item) => item.id === id);
  if (!recording) return;

  if (action === 'download') {
    downloadRecording(recording.blob, recording.filename);
  }

  if (action === 'share') {
    const shared = await shareRecording(recording.blob, recording.filename);
    if (!shared) downloadRecording(recording.blob, recording.filename);
  }

  if (action === 'delete') {
    await deleteRecording(id);
    await refreshLibrary();
  }
});

radioMode.addEventListener('change', () => {
  recorder.setRadioMode(radioMode.checked);
});

document.addEventListener('visibilitychange', () => {
  void recorder.handleVisibilityChange();
  if (recorder.isRecording() && document.visibilityState === 'hidden') {
    setStatus('The page went to the background. The phone may stop the recording.', 'error');
  }
});

window.addEventListener('beforeunload', (event) => {
  if (!recorder.isRecording()) return;
  event.preventDefault();
  event.returnValue = '';
});

if (!window.isSecureContext) {
  setStatus('Microphone recording needs HTTPS. Open the https:// address for this app.', 'error');
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

void refreshLibrary();
