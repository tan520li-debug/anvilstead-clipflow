import type { AspectRatio, PlatformId } from '../../types/studio';
import { getTotalDuration } from '../../utils/autoEditEngine';
import { readRecord, writeRecord } from './recordsDb';
import {
  compactStudioSession,
  normalizeStudioSession,
  type StudioSessionSnapshot,
} from './studioSession';

export const PROJECT_DRAFTS_STORAGE_KEY = 'clipflow_project_drafts_v1';
export const ACTIVE_PROJECT_ID_STORAGE_KEY = 'clipflow_active_project_id_v1';
const MAX_LOCAL_DRAFTS = 40;
const DRAFT_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export interface ProjectDraftRecord {
  id: string;
  name: string;
  createdAtMs: number;
  updatedAtMs: number;
  cloudSyncedAtMs?: number;
  activePlatform: PlatformId;
  aspectRatio: AspectRatio;
  clipCount: number;
  totalDurationSec: number;
  briefPreview: string;
  snapshot: StudioSessionSnapshot;
}

export interface ProjectBackupFile {
  format: 'clipflow-project-v1';
  exportedAt: string;
  draft: {
    id: string;
    name: string;
    snapshot: StudioSessionSnapshot;
  };
}

export function createDraftId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `proj_${Date.now().toString(36)}_${rand}`;
}

export function sanitizeDraftId(raw: string | undefined): string {
  if (typeof raw === 'string' && raw.length >= 1 && raw.length <= 128 && DRAFT_ID_PATTERN.test(raw)) {
    return raw;
  }
  return createDraftId();
}

export function deriveProjectName(snapshot: StudioSessionSnapshot, fallbackName?: string): string {
  const cleanedFallback = typeof fallbackName === 'string' ? fallbackName.trim() : '';
  if (cleanedFallback) {
    return cleanedFallback.slice(0, 120);
  }
  const activeProj = snapshot.projects[snapshot.activePlatform] ?? Object.values(snapshot.projects)[0];
  const titleCandidate = activeProj?.copy?.title?.trim();
  if (titleCandidate) {
    return titleCandidate.slice(0, 60);
  }
  const briefFirstLine = snapshot.brief.trim().split(/\r?\n/)[0]?.trim();
  if (briefFirstLine) {
    return briefFirstLine.slice(0, 42);
  }
  return '未命名视频项目';
}

export function buildProjectDraftRecord(
  snapshot: StudioSessionSnapshot,
  options?: {
    id?: string;
    name?: string;
    createdAtMs?: number;
    updatedAtMs?: number;
    cloudSyncedAtMs?: number;
  }
): ProjectDraftRecord {
  const now = Date.now();
  const compact = compactStudioSession(snapshot);
  const activeProj = compact.projects[compact.activePlatform] ?? Object.values(compact.projects)[0];
  const clips = activeProj?.clips ?? [];
  const totalDurationSec = Number(getTotalDuration(clips).toFixed(2));
  const aspectRatio: AspectRatio = activeProj?.aspectRatio === '4:5' ? '4:5' : '9:16';

  return {
    id: sanitizeDraftId(options?.id),
    name: deriveProjectName(compact, options?.name),
    createdAtMs: options?.createdAtMs ?? now,
    updatedAtMs: options?.updatedAtMs ?? now,
    cloudSyncedAtMs: options?.cloudSyncedAtMs,
    activePlatform: compact.activePlatform,
    aspectRatio,
    clipCount: clips.length,
    totalDurationSec,
    briefPreview: compact.brief.trim().slice(0, 140),
    snapshot: compact,
  };
}

/**
 * Recursively strips `undefined` values and oversized binary audio payloads
 * so the returned object is a clean native map safe for Firestore writes (<1MB).
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = stripUndefinedDeep(v);
    }
    return out as T;
  }
  return value;
}

export function sanitizeSnapshotForCloud(snapshot: StudioSessionSnapshot): StudioSessionSnapshot {
  const compacted = compactStudioSession(snapshot);
  const cleanedProjects: StudioSessionSnapshot['projects'] = {};
  for (const [pid, proj] of Object.entries(compacted.projects) as Array<
    [PlatformId, StudioSessionSnapshot['projects'][PlatformId]]
  >) {
    if (!proj) continue;
    cleanedProjects[pid] = {
      ...proj,
      audio: {
        ...proj.audio,
        customAudioUrl:
          proj.audio.customAudioUrl && !proj.audio.customAudioUrl.startsWith('data:') && !proj.audio.customAudioUrl.startsWith('blob:')
            ? proj.audio.customAudioUrl
            : undefined,
      },
      // Keep voiceover cue text/timings in cloud while stripping raw PCM/base64 blobs
      voiceoverCues: proj.voiceoverCues?.map((cue) => ({
        ...cue,
        audioBase64: '',
      })),
    };
  }
  return stripUndefinedDeep({
    ...compacted,
    brief: compacted.brief.slice(0, 4000),
    projects: cleanedProjects,
  });
}

export function normalizeProjectDrafts(raw: unknown): ProjectDraftRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: ProjectDraftRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<ProjectDraftRecord>;
    const normalizedSnap = normalizeStudioSession(candidate.snapshot);
    if (!normalizedSnap) continue;
    valid.push(
      buildProjectDraftRecord(normalizedSnap, {
        id: candidate.id,
        name: typeof candidate.name === 'string' ? candidate.name : undefined,
        createdAtMs: typeof candidate.createdAtMs === 'number' ? candidate.createdAtMs : Date.now(),
        updatedAtMs: typeof candidate.updatedAtMs === 'number' ? candidate.updatedAtMs : Date.now(),
        cloudSyncedAtMs:
          typeof candidate.cloudSyncedAtMs === 'number' ? candidate.cloudSyncedAtMs : undefined,
      })
    );
  }
  return valid
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .slice(0, MAX_LOCAL_DRAFTS);
}

export async function loadProjectDrafts(): Promise<ProjectDraftRecord[]> {
  try {
    const raw = await readRecord(PROJECT_DRAFTS_STORAGE_KEY);
    return normalizeProjectDrafts(raw);
  } catch {
    return [];
  }
}

export async function saveProjectDrafts(drafts: ProjectDraftRecord[]): Promise<void> {
  const trimmed = [...drafts]
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .slice(0, MAX_LOCAL_DRAFTS);
  try {
    await writeRecord(PROJECT_DRAFTS_STORAGE_KEY, trimmed);
  } catch {
    // Keep UI responsive even if IndexedDB quota is tight
  }
}

export function getActiveProjectId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(ACTIVE_PROJECT_ID_STORAGE_KEY);
    return value && DRAFT_ID_PATTERN.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function setActiveProjectId(id: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!id) {
      window.localStorage.removeItem(ACTIVE_PROJECT_ID_STORAGE_KEY);
    } else {
      window.localStorage.setItem(ACTIVE_PROJECT_ID_STORAGE_KEY, id);
    }
  } catch {
    // ignore storage restrictions
  }
}

export function serializeDraftToBackupJson(draft: ProjectDraftRecord): string {
  const payload: ProjectBackupFile = {
    format: 'clipflow-project-v1',
    exportedAt: new Date().toISOString(),
    draft: {
      id: draft.id,
      name: draft.name,
      snapshot: compactStudioSession(draft.snapshot),
    },
  };
  return JSON.stringify(payload, null, 2);
}

export function parseDraftBackupJson(rawText: string): ProjectDraftRecord | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<ProjectBackupFile> & {
      snapshot?: unknown;
      name?: unknown;
    };
    const rawSnapshot =
      parsed.format === 'clipflow-project-v1' && parsed.draft
        ? parsed.draft.snapshot
        : parsed.snapshot;
    const normalized = normalizeStudioSession(rawSnapshot);
    if (!normalized) return null;
    const importedName =
      parsed.format === 'clipflow-project-v1' && typeof parsed.draft?.name === 'string'
        ? parsed.draft.name
        : typeof parsed.name === 'string'
          ? parsed.name
          : undefined;
    return buildProjectDraftRecord(normalized, {
      id: createDraftId(),
      name: importedName ? `${importedName.slice(0, 108)} (导入)` : undefined,
    });
  } catch {
    return null;
  }
}
