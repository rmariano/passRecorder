import { extensionForMime, recordingFilename } from './mime';

export interface SavedRecording {
  id: string;
  createdAt: number;
  startedAt?: number;
  durationMs: number;
  mimeType: string;
  filename: string;
  size: number;
  blob: Blob;
}

export function withUtcStart(recording: SavedRecording): SavedRecording {
  if (typeof recording.startedAt === 'number') {
    return recording;
  }

  const startedAt = recording.createdAt - recording.durationMs;
  const extension = recording.filename.includes('.')
    ? recording.filename.slice(recording.filename.lastIndexOf('.') + 1)
    : extensionForMime(recording.mimeType);

  return {
    ...recording,
    createdAt: startedAt,
    startedAt,
    filename: recordingFilename(new Date(startedAt), extension || extensionForMime(recording.mimeType)),
  };
}

const DB_NAME = 'pass-recorder';
const STORE = 'recordings';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open recording storage'));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Storage request failed'));
  });
}

export async function saveRecording(recording: SavedRecording): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    await requestToPromise(tx.objectStore(STORE).put(recording));
  } finally {
    db.close();
  }
}

export async function listRecordings(): Promise<SavedRecording[]> {
  const db = await openDb();
  try {
    const readTx = db.transaction(STORE, 'readonly');
    const rows = await requestToPromise(readTx.objectStore(STORE).getAll()) as SavedRecording[];
    const normalized = rows.map(withUtcStart);
    const stale = normalized.filter((recording, index) => recording !== rows[index]);

    if (stale.length > 0) {
      const writeTx = db.transaction(STORE, 'readwrite');
      const store = writeTx.objectStore(STORE);
      await Promise.all(stale.map((recording) => requestToPromise(store.put(recording))));
    }

    return normalized.sort((a, b) => b.createdAt - a.createdAt);
  } finally {
    db.close();
  }
}

export async function deleteRecording(id: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    await requestToPromise(tx.objectStore(STORE).delete(id));
  } finally {
    db.close();
  }
}
