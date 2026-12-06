import type { User } from 'firebase/auth';

/**
 * Account login for the hosted product lives at https://anvilstead.com.
 * This open panel does not ship Firebase keys or a Firestore project.
 */
export const auth = {
  currentUser: null as User | null,
};

export const db = null;

export const googleProvider = null;

export function createGoogleProvider(): never {
  throw new Error('账号登录请打开 https://anvilstead.com 。这个仓库不包含登录配置。');
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const message = error instanceof Error ? error.message : String(error);
  throw new Error(`${operationType} ${path ?? ''}: ${message}`);
}

export async function syncSignedInUserProfile(_user: User): Promise<void> {
  return;
}
