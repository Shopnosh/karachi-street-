export type CustomAssetCategory = 'car' | 'character';

export interface StoredAssetRecord {
  id: string;
  name: string;
  category: CustomAssetCategory;
  data: ArrayBuffer;
  rotDeg: number;
  scale: number;
  sizeBytes: number;
  triCount: number;
  createdAt: number;
}

export interface CustomAssetMeta {
  id: string;
  name: string;
  category: CustomAssetCategory;
  rotDeg: number;
  scale: number;
  sizeBytes: number;
  triCount: number;
  createdAt: number;
}

const DB_NAME = 'karachi_streets_assets_v1';
const DB_VERSION = 1;
const STORE_NAME = 'glb_assets';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function toMeta(rec: StoredAssetRecord): CustomAssetMeta {
  return {
    id: rec.id,
    name: rec.name,
    category: rec.category,
    rotDeg: rec.rotDeg,
    scale: rec.scale,
    sizeBytes: rec.sizeBytes,
    triCount: rec.triCount,
    createdAt: rec.createdAt,
  };
}

export async function listStoredAssets(): Promise<CustomAssetMeta[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = ((req.result as StoredAssetRecord[]) || []).map(toMeta);
        list.sort((a, b) => b.createdAt - a.createdAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getStoredAsset(id: string): Promise<StoredAssetRecord | null> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve((req.result as StoredAssetRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveStoredAsset(record: StoredAssetRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage quota errors gracefully
  }
}

export async function updateStoredAssetTransform(
  id: string,
  patch: Partial<Pick<StoredAssetRecord, 'rotDeg' | 'scale' | 'triCount'>>
): Promise<void> {
  const existing = await getStoredAsset(id);
  if (!existing) return;
  await saveStoredAsset({ ...existing, ...patch });
}

export async function deleteStoredAsset(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}
