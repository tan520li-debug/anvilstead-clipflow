import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../../firebase';
import {
  buildProjectDraftRecord,
  sanitizeDraftId,
  sanitizeSnapshotForCloud,
  type ProjectDraftRecord,
} from './projectDrafts';
import { normalizeStudioSession } from './studioSession';

const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const MAX_NAME_LEN = 120;
const MAX_BRIEF_LEN = 4000;

function timestampToMs(value: unknown): number {
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as Timestamp).toMillis === 'function') {
    return (value as Timestamp).toMillis();
  }
  return Date.now();
}

function getVerifiedCurrentUser() {
  const user = auth.currentUser;
  if (!user || !user.uid || user.uid.length > 128 || !ID_PATTERN.test(user.uid)) {
    return null;
  }
  if (!user.emailVerified) {
    return null;
  }
  return user;
}

export async function saveProjectDraftToCloud(draft: ProjectDraftRecord): Promise<number | null> {
  const user = getVerifiedCurrentUser();
  if (!user) return null;

  const projectId = sanitizeDraftId(draft.id);
  const cleanSnapshot = sanitizeSnapshotForCloud(draft.snapshot);
  const name = (draft.name.trim() || '未命名视频项目').slice(0, MAX_NAME_LEN);
  const brief = (cleanSnapshot.brief || '').slice(0, MAX_BRIEF_LEN);
  const targetDuration = Math.min(120, Math.max(5, Number(cleanSnapshot.targetDuration) || 15));
  const bpm = Math.min(240, Math.max(40, Math.round(Number(cleanSnapshot.bpm) || 128)));
  const clipCount = Math.min(500, Math.max(0, Math.round(Number(draft.clipCount) || 0)));
  const totalDurationSec = Math.min(3600, Math.max(0, Number(draft.totalDurationSec) || 0));

  const docPath = `users/${user.uid}/projects/${projectId}`;
  const docRef = doc(db, 'users', user.uid, 'projects', projectId);

  try {
    const existingSnap = await getDoc(docRef);
    const mutableFields = {
      name,
      brief,
      activePlatform: cleanSnapshot.activePlatform,
      editingStyle: cleanSnapshot.editingStyle,
      aspectRatio: draft.aspectRatio === '4:5' ? '4:5' : '9:16',
      targetDuration,
      bpm,
      clipCount,
      totalDurationSec,
      snapshot: cleanSnapshot,
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(docRef, mutableFields);
    } else {
      await setDoc(docRef, {
        id: projectId,
        ownerId: user.uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
    return Date.now();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function listCloudProjectDrafts(): Promise<ProjectDraftRecord[]> {
  const user = getVerifiedCurrentUser();
  if (!user) return [];

  const colPath = `users/${user.uid}/projects`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'projects'),
      where('ownerId', '==', user.uid)
    );
    const snap = await getDocs(q);
    const results: ProjectDraftRecord[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const normalized = normalizeStudioSession(data.snapshot);
      if (!normalized) return;
      const updatedAtMs = timestampToMs(data.updatedAt);
      const createdAtMs = timestampToMs(data.createdAt);
      results.push(
        buildProjectDraftRecord(normalized, {
          id: typeof data.id === 'string' ? data.id : docSnap.id,
          name: typeof data.name === 'string' ? data.name : undefined,
          createdAtMs,
          updatedAtMs,
          cloudSyncedAtMs: updatedAtMs,
        })
      );
    });
    return results.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function deleteCloudProjectDraft(projectId: string): Promise<void> {
  const user = getVerifiedCurrentUser();
  if (!user) return;
  if (!projectId || projectId.length > 128 || !ID_PATTERN.test(projectId)) return;

  const docPath = `users/${user.uid}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
