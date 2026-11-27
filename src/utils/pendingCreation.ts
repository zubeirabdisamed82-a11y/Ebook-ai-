import type { AttachedChatFile, CreationMode } from '../types';

export interface PendingCreationRecord {
  id: string;
  ownerUserId: string | null;
  prompt: string;
  mode: CreationMode;
  bookType: string;
  preferences: {
    templateName: string | null;
  };
  fileNames: string[];
  filesPreservedInIndexedDb: boolean;
  createdAt: string;
}

const PENDING_STORAGE_PREFIX = 'ebook_ai_pending_req_';
const ACTIVE_PENDING_KEY = 'ebook_ai_active_pending_id';
const IDB_NAME = 'ebook_ai_pending_files';
const IDB_STORE = 'attachments';

function generatePendingId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `pending_${crypto.randomUUID()}`;
  }
  return `pending_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function openAttachmentsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'pendingId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function saveFilesToIndexedDb(
  pendingId: string,
  attachments: AttachedChatFile[],
): Promise<boolean> {
  const realFiles = attachments
    .filter((item): item is AttachedChatFile & { file: File } => Boolean(item.file))
    .map((item) => ({
      id: item.id,
      name: item.name,
      kind: item.kind,
      sizeLabel: item.sizeLabel,
      file: item.file,
    }));

  if (realFiles.length === 0) return true;

  try {
    const db = await openAttachmentsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({ pendingId, files: realFiles });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to write attachments'));
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function loadFilesFromIndexedDb(pendingId: string): Promise<AttachedChatFile[]> {
  try {
    const db = await openAttachmentsDb();
    const result = await new Promise<{ pendingId: string; files: AttachedChatFile[] } | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(pendingId);
        req.onsuccess = () => resolve(req.result as { pendingId: string; files: AttachedChatFile[] } | undefined);
        req.onerror = () => reject(req.error);
      },
    );
    db.close();
    return result?.files ?? [];
  } catch {
    return [];
  }
}

async function deleteFilesFromIndexedDb(pendingId: string): Promise<void> {
  try {
    const db = await openAttachmentsDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(pendingId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export async function savePendingCreation(input: {
  prompt: string;
  mode: CreationMode;
  bookType: string;
  templateName?: string | null;
  attachments: AttachedChatFile[];
}): Promise<PendingCreationRecord> {
  const id = generatePendingId();
  const filesPreservedInIndexedDb = await saveFilesToIndexedDb(id, input.attachments);

  const record: PendingCreationRecord = {
    id,
    ownerUserId: null,
    prompt: input.prompt,
    mode: input.mode,
    bookType: input.bookType,
    preferences: {
      templateName: input.templateName ?? null,
    },
    fileNames: input.attachments.map((f) => f.name),
    filesPreservedInIndexedDb,
    createdAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(`${PENDING_STORAGE_PREFIX}${id}`, JSON.stringify(record));
    localStorage.setItem(ACTIVE_PENDING_KEY, id);
  } catch {
    // Ignore storage quota errors
  }

  return record;
}

export function getActivePendingCreation(): PendingCreationRecord | null {
  try {
    const id = localStorage.getItem(ACTIVE_PENDING_KEY);
    if (!id) return null;
    const raw = localStorage.getItem(`${PENDING_STORAGE_PREFIX}${id}`);
    if (!raw) return null;
    return JSON.parse(raw) as PendingCreationRecord;
  } catch {
    return null;
  }
}

export async function claimPendingCreationForUser(
  currentUserId: string,
): Promise<{
  record: PendingCreationRecord;
  attachments: AttachedChatFile[];
  needsFileReattach: boolean;
} | null> {
  const record = getActivePendingCreation();
  if (!record) return null;

  // Never trust a pending ID that is already attached to a different user
  if (record.ownerUserId !== null && record.ownerUserId !== currentUserId) {
    return null;
  }

  const attachments = record.filesPreservedInIndexedDb
    ? await loadFilesFromIndexedDb(record.id)
    : [];

  const needsFileReattach =
    record.fileNames.length > 0 && (!record.filesPreservedInIndexedDb || attachments.length === 0);

  // Attach locally in this session and delete the pending local copy once claimed
  try {
    localStorage.removeItem(`${PENDING_STORAGE_PREFIX}${record.id}`);
    localStorage.removeItem(ACTIVE_PENDING_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
  await deleteFilesFromIndexedDb(record.id);

  return {
    record: { ...record, ownerUserId: currentUserId },
    attachments,
    needsFileReattach,
  };
}
