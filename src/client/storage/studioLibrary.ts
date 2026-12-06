import type { ClonedVoiceProfile, DigitalHumanProfile, MediaAsset } from '../../types/studio';
import { BUILTIN_MEDIA_ASSETS } from '../../utils/autoEditEngine';
import { BUILTIN_DIGITAL_HUMAN_PRESETS } from '../../utils/digitalHumanAssets';
import { deleteRecord, readRecord, writeRecord } from './recordsDb';
import {
  compactStudioSession,
  normalizeStudioSession,
  restoreSpilledCueAudio,
  spillOversizedCueAudio,
  spilledCueAudioKeys,
  STUDIO_SESSION_STORAGE_KEY,
  type StudioSessionSnapshot,
} from './studioSession';

export const DH_PROFILES_STORAGE_KEY = 'clipflow_digital_humans_v1';
export const DH_UPLOADED_ASSETS_STORAGE_KEY = 'clipflow_dh_uploaded_assets_v1';
export const USER_MEDIA_ASSETS_STORAGE_KEY = 'clipflow_user_media_assets_v1';
export const CLONED_VOICES_STORAGE_KEY = 'clipflow_cloned_voices_v1';
export const MEDIA_BLOB_KEY_PREFIX = 'clipflow-media-blob:';

const MAX_STORED_PROFILES = 6;
const MAX_STORED_VOICES = 6;
const MAX_STORED_DH_UPLOADS = 12;
const MAX_STORED_LIBRARY_ASSETS = 60;
const SAMPLE_AUDIO_KEEP_CHARS = 350_000;
const UPLOADED_DATA_URL_MAX_CHARS = 12_000_000;

export interface StudioLibrarySnapshot {
  digitalHumans: DigitalHumanProfile[];
  clonedVoices: ClonedVoiceProfile[];
  assets: MediaAsset[];
  session: StudioSessionSnapshot | null;
}

const pendingMigrations = new Map<string, Promise<unknown>>();
const saveQueues = new Map<string, Promise<void>>();
const persistedMediaBlobIds = new Set<string>();

export function mediaBlobStorageKey(assetId: string): string {
  return `${MEDIA_BLOB_KEY_PREFIX}${assetId}`;
}

function enqueueSave(key: string, run: () => Promise<void>): Promise<void> {
  const previous = saveQueues.get(key) ?? Promise.resolve();
  const finished = previous.then(run, run);
  saveQueues.set(
    key,
    finished.then(
      () => undefined,
      () => undefined,
    ),
  );
  return finished;
}

function readLocalJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw == null) return undefined;
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

function clearLegacyLocalStorage(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // IndexedDB already holds the record.
  }
}

async function migrateLocalStorageRecord(key: string): Promise<unknown> {
  const existing = await readRecord(key);
  if (existing !== undefined) return existing;
  const fromLocal = readLocalJson(key);
  if (fromLocal === undefined) return undefined;
  await enqueueSave(key, async () => {
    try {
      await writeRecord(key, fromLocal);
      clearLegacyLocalStorage(key);
    } catch {
      // Keep localStorage so a later open can migrate it.
    }
  });
  return fromLocal;
}

function readMigratedRecord(key: string): Promise<unknown> {
  const pending = pendingMigrations.get(key);
  if (pending) return pending;
  const next = migrateLocalStorageRecord(key).finally(() => {
    pendingMigrations.delete(key);
  });
  pendingMigrations.set(key, next);
  return next;
}

export function normalizeStoredDigitalHumans(raw: unknown): DigitalHumanProfile[] {
  try {
    if (!Array.isArray(raw)) return [];
    return (raw as DigitalHumanProfile[]).map((profile) => {
      const hasValidUrl =
        typeof profile.avatarUrl === 'string' &&
        profile.avatarUrl.length > 0 &&
        !profile.avatarUrl.startsWith('blob:');
      return {
        ...profile,
        avatarUrl: hasValidUrl ? profile.avatarUrl : BUILTIN_DIGITAL_HUMAN_PRESETS[0].avatarUrl,
        avatarMediaType: hasValidUrl ? profile.avatarMediaType : 'image',
      };
    });
  } catch {
    return [];
  }
}

export function normalizeStoredClonedVoices(raw: unknown): ClonedVoiceProfile[] {
  return Array.isArray(raw) ? (raw as ClonedVoiceProfile[]) : [];
}

export function serializeUploadedAssetsForStorage(assets: MediaAsset[]): MediaAsset[] {
  const result: MediaAsset[] = [];
  const seenIds = new Set<string>();
  for (const asset of assets) {
    if (asset.source !== 'upload') continue;
    if (seenIds.has(asset.id)) continue;
    if (asset.url.startsWith('blob:') || asset.url.startsWith(MEDIA_BLOB_KEY_PREFIX)) {
      seenIds.add(asset.id);
      result.push({
        ...asset,
        url: mediaBlobStorageKey(asset.id),
      });
    } else if (
      typeof asset.url === 'string' &&
      asset.url.length > 0 &&
      asset.url.length < UPLOADED_DATA_URL_MAX_CHARS
    ) {
      seenIds.add(asset.id);
      result.push(asset);
    }
    if (result.length >= MAX_STORED_LIBRARY_ASSETS) break;
  }
  return result;
}

export function restoreHydratedMediaAssets(
  storedRaw: unknown,
  blobUrlByKey: ReadonlyMap<string, string>,
): MediaAsset[] {
  if (!Array.isArray(storedRaw)) return [];
  const restored: MediaAsset[] = [];
  const seenIds = new Set<string>();
  for (const item of storedRaw as MediaAsset[]) {
    if (!item || typeof item.id !== 'string' || typeof item.url !== 'string' || seenIds.has(item.id)) {
      continue;
    }
    if (item.url.startsWith(MEDIA_BLOB_KEY_PREFIX)) {
      const objectUrl = blobUrlByKey.get(item.url);
      if (!objectUrl) continue;
      seenIds.add(item.id);
      restored.push({
        ...item,
        source: 'upload',
        url: objectUrl,
      });
      continue;
    }
    if (!item.url.startsWith('blob:') && item.url.length > 0) {
      seenIds.add(item.id);
      restored.push({
        ...item,
        source: 'upload',
      });
    }
  }
  return restored;
}

/** Rebuild the asset list from saved user uploads, digital-human uploads, and built-in samples. */
export function assembleLibraryAssets(
  uploadedRaw: unknown,
  profilesRaw: unknown,
  userAssets: MediaAsset[] = [],
): MediaAsset[] {
  const persistedAssets: MediaAsset[] = [];
  const seenIds = new Set<string>(BUILTIN_MEDIA_ASSETS.map((asset) => asset.id));
  const seenUrls = new Set<string>(BUILTIN_MEDIA_ASSETS.map((asset) => asset.url));
  try {
    for (const item of userAssets) {
      if (item && typeof item.id === 'string' && typeof item.url === 'string' && !seenIds.has(item.id)) {
        seenIds.add(item.id);
        seenUrls.add(item.url);
        persistedAssets.push(item);
      }
    }
    if (Array.isArray(uploadedRaw)) {
      for (const item of uploadedRaw as MediaAsset[]) {
        if (
          item &&
          typeof item.id === 'string' &&
          typeof item.url === 'string' &&
          !item.url.startsWith('blob:') &&
          !item.url.startsWith(MEDIA_BLOB_KEY_PREFIX) &&
          !seenIds.has(item.id)
        ) {
          seenIds.add(item.id);
          seenUrls.add(item.url);
          persistedAssets.push(item);
        }
      }
    }
    if (Array.isArray(profilesRaw)) {
      for (const prof of profilesRaw as DigitalHumanProfile[]) {
        if (
          prof &&
          typeof prof.avatarUrl === 'string' &&
          prof.avatarUrl.startsWith('data:') &&
          !prof.avatarUrl.startsWith('data:image/svg+xml') &&
          !seenUrls.has(prof.avatarUrl)
        ) {
          const assetId = prof.avatarAssetId || `dh-upload-${prof.id}`;
          if (!seenIds.has(assetId)) {
            seenIds.add(assetId);
            seenUrls.add(prof.avatarUrl);
            persistedAssets.push({
              id: assetId,
              name: `${prof.name}-形象`,
              type: prof.avatarMediaType === 'video' ? 'video' : 'image',
              url: prof.avatarUrl,
              duration: 5,
              width: 540,
              height: 720,
              source: 'upload',
            });
          }
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return [...persistedAssets, ...BUILTIN_MEDIA_ASSETS];
}

export function preferSessionRecords<T extends { id: string }>(current: T[], stored: T[]): T[] {
  if (current.length === 0) return stored;
  const ids = new Set(current.map((item) => item.id));
  const rest = stored.filter((item) => !ids.has(item.id));
  return rest.length === 0 ? current : [...current, ...rest];
}

export function mergeHydratedAssets(current: MediaAsset[], hydrated: MediaAsset[]): MediaAsset[] {
  const hydratedIds = new Set(hydrated.map((asset) => asset.id));
  const addedDuringLoad = current.filter((asset) => !hydratedIds.has(asset.id));
  return addedDuringLoad.length === 0 ? hydrated : [...addedDuringLoad, ...hydrated];
}

async function hydrateStoredUserMediaAssets(userAssetsRaw: unknown): Promise<MediaAsset[]> {
  if (!Array.isArray(userAssetsRaw)) return [];
  const blobKeys: Array<{ assetId: string; key: string }> = [];
  for (const item of userAssetsRaw as MediaAsset[]) {
    if (item && typeof item.id === 'string' && typeof item.url === 'string' && item.url.startsWith(MEDIA_BLOB_KEY_PREFIX)) {
      blobKeys.push({ assetId: item.id, key: item.url });
    }
  }
  const blobUrlByKey = new Map<string, string>();
  if (blobKeys.length > 0) {
    await Promise.all(
      blobKeys.map(async ({ assetId, key }) => {
        try {
          const stored = await readRecord(key);
          if (stored instanceof Blob) {
            const objectUrl = URL.createObjectURL(stored);
            blobUrlByKey.set(key, objectUrl);
            persistedMediaBlobIds.add(assetId);
          }
        } catch {
          // Skip unreadable blob records cleanly.
        }
      }),
    );
  }
  return restoreHydratedMediaAssets(userAssetsRaw, blobUrlByKey);
}

export async function loadStudioLibrary(): Promise<StudioLibrarySnapshot> {
  const [profilesRaw, uploadedRaw, userMediaRaw, voicesRaw, sessionRaw] = await Promise.all([
    readMigratedRecord(DH_PROFILES_STORAGE_KEY),
    readMigratedRecord(DH_UPLOADED_ASSETS_STORAGE_KEY),
    readRecord(USER_MEDIA_ASSETS_STORAGE_KEY).catch(() => undefined),
    readMigratedRecord(CLONED_VOICES_STORAGE_KEY),
    readMigratedRecord(STUDIO_SESSION_STORAGE_KEY),
  ]);
  const restoredUserAssets = await hydrateStoredUserMediaAssets(userMediaRaw);
  return {
    digitalHumans: normalizeStoredDigitalHumans(profilesRaw),
    clonedVoices: normalizeStoredClonedVoices(voicesRaw),
    assets: assembleLibraryAssets(uploadedRaw, profilesRaw, restoredUserAssets),
    session: await hydrateStudioSession(normalizeStudioSession(sessionRaw)),
  };
}

async function hydrateStudioSession(
  session: StudioSessionSnapshot | null,
): Promise<StudioSessionSnapshot | null> {
  if (!session) return null;
  const keys = spilledCueAudioKeys(session);
  if (keys.length === 0) return session;
  const audioByKey = new Map<string, string>();
  await Promise.all(
    keys.map(async (key) => {
      const stored = await readRecord(key);
      if (typeof stored === 'string' && stored.length > 0) audioByKey.set(key, stored);
    }),
  );
  return restoreSpilledCueAudio(session, audioByKey);
}

function compactDigitalHumanProfiles(profiles: DigitalHumanProfile[]): DigitalHumanProfile[] {
  return profiles.map((profile, index) =>
    index === 0
      ? {
          ...profile,
          sampleAudioBase64:
            profile.sampleAudioBase64 && profile.sampleAudioBase64.length < SAMPLE_AUDIO_KEEP_CHARS
              ? profile.sampleAudioBase64
              : undefined,
        }
      : { ...profile, sampleAudioBase64: undefined, sampleAudioMimeType: undefined },
  );
}

export function saveDigitalHumanProfiles(profiles: DigitalHumanProfile[]): Promise<void> {
  const trimmed = profiles.slice(0, MAX_STORED_PROFILES);
  return enqueueSave(DH_PROFILES_STORAGE_KEY, async () => {
    try {
      await writeRecord(DH_PROFILES_STORAGE_KEY, trimmed);
      clearLegacyLocalStorage(DH_PROFILES_STORAGE_KEY);
    } catch {
      // If the audio payload exceeds the storage quota, keep compact profiles and avatarUrl.
      try {
        await writeRecord(DH_PROFILES_STORAGE_KEY, compactDigitalHumanProfiles(trimmed));
        clearLegacyLocalStorage(DH_PROFILES_STORAGE_KEY);
      } catch {
        // ignore storage quota errors
      }
    }
  });
}

export function saveClonedVoices(voices: ClonedVoiceProfile[]): Promise<void> {
  const trimmed = voices.slice(0, MAX_STORED_VOICES);
  return enqueueSave(CLONED_VOICES_STORAGE_KEY, async () => {
    try {
      await writeRecord(CLONED_VOICES_STORAGE_KEY, trimmed);
      clearLegacyLocalStorage(CLONED_VOICES_STORAGE_KEY);
    } catch {
      // ignore storage quota errors
    }
  });
}

export function saveStudioSession(session: StudioSessionSnapshot): Promise<void> {
  return enqueueSave(STUDIO_SESSION_STORAGE_KEY, async () => {
    try {
      await writeRecord(STUDIO_SESSION_STORAGE_KEY, session);
    } catch {
      const spilled = spillOversizedCueAudio(session);
      try {
        for (const item of spilled.spilled) {
          await writeRecord(item.key, item.audioBase64);
        }
        await writeRecord(STUDIO_SESSION_STORAGE_KEY, compactStudioSession(spilled.session));
      } catch {
        try {
          await writeRecord(STUDIO_SESSION_STORAGE_KEY, compactStudioSession(session));
        } catch {
          // ignore storage quota errors
        }
      }
    }
  });
}

export function saveUploadedMediaBlob(assetId: string, blob: Blob): Promise<void> {
  const key = mediaBlobStorageKey(assetId);
  persistedMediaBlobIds.add(assetId);
  return enqueueSave(key, async () => {
    try {
      await writeRecord(key, blob);
    } catch {
      persistedMediaBlobIds.delete(assetId);
    }
  });
}

export function deleteUploadedMediaBlob(assetId: string): Promise<void> {
  const key = mediaBlobStorageKey(assetId);
  persistedMediaBlobIds.delete(assetId);
  return enqueueSave(key, async () => {
    try {
      await deleteRecord(key);
    } catch {
      // ignore IndexedDB delete errors
    }
  });
}

export function saveUploadedAssets(assets: MediaAsset[]): Promise<void> {
  const serializedAll = serializeUploadedAssetsForStorage(assets);
  const blobAssetsToEnsure = assets.filter(
    (asset) =>
      asset.source === 'upload' &&
      asset.url.startsWith('blob:') &&
      !persistedMediaBlobIds.has(asset.id),
  );
  const dhUploaded = assets
    .filter(
      (asset) =>
        asset.source === 'upload' &&
        (asset.id.startsWith('dh-upload-') || asset.id.startsWith('dh-asset-')) &&
        asset.url.startsWith('data:') &&
        asset.url.length < UPLOADED_DATA_URL_MAX_CHARS,
    )
    .slice(0, MAX_STORED_DH_UPLOADS);

  return enqueueSave(USER_MEDIA_ASSETS_STORAGE_KEY, async () => {
    // Ensure any blob-backed upload has its binary payload written to IndexedDB.
    for (const asset of blobAssetsToEnsure) {
      const key = mediaBlobStorageKey(asset.id);
      try {
        const existing = await readRecord(key);
        if (existing instanceof Blob) {
          persistedMediaBlobIds.add(asset.id);
          continue;
        }
        const res = await fetch(asset.url);
        if (res.ok) {
          const blob = await res.blob();
          await writeRecord(key, blob);
          persistedMediaBlobIds.add(asset.id);
        }
      } catch {
        // Ignore individual blob fetch/storage errors so other assets still persist.
      }
    }

    try {
      await writeRecord(USER_MEDIA_ASSETS_STORAGE_KEY, serializedAll);
    } catch {
      // If quota is tight, retry saving the most recent 20 assets.
      try {
        await writeRecord(USER_MEDIA_ASSETS_STORAGE_KEY, serializedAll.slice(0, 20));
      } catch {
        // ignore storage quota errors
      }
    }

    try {
      await writeRecord(DH_UPLOADED_ASSETS_STORAGE_KEY, dhUploaded);
      clearLegacyLocalStorage(DH_UPLOADED_ASSETS_STORAGE_KEY);
    } catch {
      // ignore storage quota errors
    }
  });
}
