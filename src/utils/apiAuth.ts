export interface AuthAccountUser {
  uid: string;
  displayName: string;
  email: string | null;
  photoUrl: string | null;
}

export interface SavedAccountSummary extends AuthAccountUser {
  lastUsedAt: number;
}

export interface AuthSnapshot {
  ready: boolean;
  authenticated: boolean;
  method: 'google' | 'passcode' | null;
  user: AuthAccountUser | null;
}

export interface AuthStatusSnapshot {
  firebaseEnabled: boolean;
  envConfigured: boolean;
  claimed: boolean;
  needsSetup: boolean;
  authenticated: boolean;
}

export interface GoogleSignInOptions {
  loginHint?: string | null;
  forceAccountPicker?: boolean;
}

type AuthStateListener = (authenticated: boolean, snapshot: AuthSnapshot) => void;
type AuthPromptListener = () => void;
type SavedAccountsListener = (accounts: SavedAccountSummary[]) => void;

const SAVED_ACCOUNTS_STORAGE_KEY = 'clipflow_recent_accounts_v1';
const MAX_SAVED_ACCOUNTS = 8;

// Strictly held in JS/React memory (never persisted to localStorage or sessionStorage).
let memorySessionToken: string | null = null;
let authSnapshot: AuthSnapshot = {
  ready: false,
  authenticated: false,
  method: null,
  user: null,
};
let authInitialized = false;
let firebaseTokenProvider: (() => Promise<string | null>) | null = null;

const authStateListeners = new Set<AuthStateListener>();
const authPromptListeners = new Set<AuthPromptListener>();
const savedAccountsListeners = new Set<SavedAccountsListener>();

function readSavedAccountsFromStorage(): SavedAccountSummary[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid: SavedAccountSummary[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<SavedAccountSummary>;
      if (typeof rec.uid !== 'string' || !rec.uid.trim() || seen.has(rec.uid)) continue;
      seen.add(rec.uid);
      valid.push({
        uid: rec.uid,
        displayName:
          typeof rec.displayName === 'string' && rec.displayName.trim()
            ? rec.displayName.trim()
            : typeof rec.email === 'string' && rec.email.includes('@')
              ? rec.email.split('@')[0]
              : 'ClipFlow 用户',
        email: typeof rec.email === 'string' && rec.email.trim() ? rec.email.trim() : null,
        photoUrl:
          typeof rec.photoUrl === 'string' && rec.photoUrl.startsWith('https://')
            ? rec.photoUrl
            : null,
        lastUsedAt: typeof rec.lastUsedAt === 'number' && Number.isFinite(rec.lastUsedAt) ? rec.lastUsedAt : 0,
      });
    }
    return valid.sort((a, b) => b.lastUsedAt - a.lastUsedAt).slice(0, MAX_SAVED_ACCOUNTS);
  } catch {
    return [];
  }
}

function writeSavedAccountsToStorage(accounts: SavedAccountSummary[]): void {
  if (typeof window === 'undefined') return;
  try {
    // Store only non-sensitive display metadata (no tokens/credentials).
    window.localStorage.setItem(SAVED_ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    // ignore storage quota or privacy-mode errors
  }
}

function emitSavedAccounts(accounts: SavedAccountSummary[]): void {
  const copy = accounts.map((acc) => ({ ...acc }));
  for (const listener of savedAccountsListeners) {
    try {
      listener(copy);
    } catch {
      // ignore listener errors
    }
  }
}

export function getSavedAccounts(): SavedAccountSummary[] {
  return readSavedAccountsFromStorage();
}

export function subscribeSavedAccounts(listener: SavedAccountsListener): () => void {
  savedAccountsListeners.add(listener);
  return () => {
    savedAccountsListeners.delete(listener);
  };
}

function rememberAccount(user: AuthAccountUser): void {
  const existing = readSavedAccountsFromStorage().filter(
    (item) => item.uid !== user.uid && (!user.email || item.email !== user.email)
  );
  const next: SavedAccountSummary[] = [
    {
      uid: user.uid,
      displayName: user.displayName,
      email: user.email,
      photoUrl: user.photoUrl,
      lastUsedAt: Date.now(),
    },
    ...existing,
  ].slice(0, MAX_SAVED_ACCOUNTS);
  writeSavedAccountsToStorage(next);
  emitSavedAccounts(next);
}

export function removeSavedAccount(uid: string): void {
  const next = readSavedAccountsFromStorage().filter((item) => item.uid !== uid);
  writeSavedAccountsToStorage(next);
  emitSavedAccounts(next);
}

export function formatGoogleAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return '你已取消 Google 登录窗口，需要时可重新点击登录。';
  }
  if (code === 'auth/popup-blocked') {
    return '浏览器拦截了登录弹窗，请允许本页面弹出窗口后再试一次。';
  }
  if (code === 'auth/unauthorized-domain') {
    return '当前页面域名尚未加入 Firebase 授权域名列表，请联系管理员或在当前账号重新配置 Firebase。';
  }
  if (code === 'auth/operation-not-allowed') {
    return '当前 Firebase 项目尚未启用 Google 登录方式，请在 Firebase 控制台开启后重试。';
  }
  if (code === 'auth/network-request-failed') {
    return '网络连接异常，无法连接 Google 登录服务，请检查网络后重试。';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return '该邮箱已绑定其他登录方式，请使用原方式登录。';
  }
  return code ? `Google 账号登录失败（${code}），请稍后重试。` : 'Google 账号登录失败，请稍后重试。';
}

function emitAuthState(): void {
  const copy: AuthSnapshot = { ...authSnapshot };
  for (const listener of authStateListeners) {
    try {
      listener(copy.authenticated, copy);
    } catch {
      // ignore listener errors
    }
  }
}

export function getAuthSnapshot(): AuthSnapshot {
  return { ...authSnapshot };
}

export function getApiSessionToken(): string | null {
  return memorySessionToken;
}

export function isApiAuthenticated(): boolean {
  return Boolean(memorySessionToken);
}

export function setApiSessionToken(
  token: string | null,
  options?: { method?: 'google' | 'passcode'; user?: AuthAccountUser | null }
): void {
  const normalized = typeof token === 'string' && token.trim() ? token.trim() : null;
  memorySessionToken = normalized;
  if (normalized) {
    authSnapshot = {
      ready: true,
      authenticated: true,
      method: options?.method ?? (authSnapshot.user ? 'google' : 'passcode'),
      user: options?.user !== undefined ? options.user : authSnapshot.user,
    };
  } else {
    authSnapshot = {
      ready: true,
      authenticated: false,
      method: null,
      user: null,
    };
  }
  emitAuthState();
}

export async function ensureFreshAuthToken(): Promise<string | null> {
  if (firebaseTokenProvider) {
    try {
      const fresh = await firebaseTokenProvider();
      if (fresh) {
        memorySessionToken = fresh;
        return fresh;
      }
    } catch {
      // fallback to existing in-memory token if refresh temporarily fails
    }
  }
  return memorySessionToken;
}

export function subscribeAuthState(listener: AuthStateListener): () => void {
  authStateListeners.add(listener);
  return () => {
    authStateListeners.delete(listener);
  };
}

export function subscribeAuthRequired(listener: AuthPromptListener): () => void {
  authPromptListeners.add(listener);
  return () => {
    authPromptListeners.delete(listener);
  };
}

export function requestAuthPrompt(): void {
  for (const listener of authPromptListeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

export function initAccountAuth(): void {
  if (authInitialized || typeof window === 'undefined') return;
  authInitialized = true;

  void Promise.all([import('../firebase'), import('firebase/auth')])
    .then(([{ auth, syncSignedInUserProfile }, { onIdTokenChanged }]) => {
      firebaseTokenProvider = async () => {
        const current = auth.currentUser;
        if (!current) return null;
        return current.getIdToken();
      };

      onIdTokenChanged(auth, (firebaseUser) => {
        if (!firebaseUser) {
          if (authSnapshot.method === 'google') {
            setApiSessionToken(null);
          } else {
            authSnapshot = { ...authSnapshot, ready: true };
            emitAuthState();
          }
          return;
        }

        const accountUser: AuthAccountUser = {
          uid: firebaseUser.uid,
          displayName:
            firebaseUser.displayName?.trim() ||
            firebaseUser.email?.split('@')[0] ||
            'ClipFlow 用户',
          email: firebaseUser.email ?? null,
          photoUrl: firebaseUser.photoURL ?? null,
        };

        void firebaseUser
          .getIdToken()
          .then((idToken) => {
            rememberAccount(accountUser);
            setApiSessionToken(idToken, { method: 'google', user: accountUser });
            void syncSignedInUserProfile(firebaseUser).catch((err) => {
              console.error('[auth] profile sync warning:', err);
            });
          })
          .catch(() => {
            setApiSessionToken(null);
          });
      });
    })
    .catch(() => {
      authSnapshot = { ...authSnapshot, ready: true };
      emitAuthState();
    });
}

export async function signInWithGoogleAccount(
  options?: GoogleSignInOptions
): Promise<AuthAccountUser> {
  const [{ auth, createGoogleProvider, syncSignedInUserProfile }, { signInWithPopup }] =
    await Promise.all([import('../firebase'), import('firebase/auth')]);

  const provider = createGoogleProvider(options);
  const credential = await signInWithPopup(auth, provider);
  const firebaseUser = credential.user;
  const idToken = await firebaseUser.getIdToken(true);
  const accountUser: AuthAccountUser = {
    uid: firebaseUser.uid,
    displayName:
      firebaseUser.displayName?.trim() ||
      firebaseUser.email?.split('@')[0] ||
      'ClipFlow 用户',
    email: firebaseUser.email ?? null,
    photoUrl: firebaseUser.photoURL ?? null,
  };

  rememberAccount(accountUser);
  setApiSessionToken(idToken, { method: 'google', user: accountUser });
  void syncSignedInUserProfile(firebaseUser).catch((err) => {
    console.error('[auth] profile sync warning:', err);
  });
  return accountUser;
}

export async function signOutAccount(): Promise<void> {
  try {
    const [{ auth }, { signOut }] = await Promise.all([
      import('../firebase'),
      import('firebase/auth'),
    ]);
    if (auth.currentUser) {
      await signOut(auth);
    }
  } catch {
    // ignore sign-out errors if Firebase wasn't initialized
  }
  setApiSessionToken(null);
}

export function getAuthHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  if (memorySessionToken) {
    headers.set('x-clipflow-token', memorySessionToken);
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }
  return headers;
}

export async function fetchAuthStatus(): Promise<AuthStatusSnapshot> {
  await ensureFreshAuthToken();
  const res = await fetch('/api/auth/status', {
    method: 'GET',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    return {
      firebaseEnabled: true,
      envConfigured: false,
      claimed: false,
      needsSetup: false,
      authenticated: isApiAuthenticated(),
    };
  }
  const data = (await res.json()) as Partial<AuthStatusSnapshot>;
  return {
    firebaseEnabled: data.firebaseEnabled !== false,
    envConfigured: Boolean(data.envConfigured),
    claimed: Boolean(data.claimed),
    needsSetup: Boolean(data.needsSetup),
    authenticated: Boolean(data.authenticated),
  };
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  await ensureFreshAuthToken();
  const headers = getAuthHeaders(init?.headers);
  const res = await fetch(input, {
    ...init,
    headers,
  });

  if (res.status === 401) {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url;
    if (!urlStr.includes('/api/auth/')) {
      setApiSessionToken(null);
      requestAuthPrompt();
    }
  }

  return res;
}
