import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  fetchAuthStatus,
  formatGoogleAuthError,
  getAuthSnapshot,
  getSavedAccounts,
  removeSavedAccount,
  setApiSessionToken,
  signInWithGoogleAccount,
  signOutAccount,
  subscribeAuthState,
  subscribeSavedAccounts,
  type AuthSnapshot,
  type AuthStatusSnapshot,
  type GoogleSignInOptions,
  type SavedAccountSummary,
} from '../utils/apiAuth';

interface AccessTokenModalProps {
  onClose: () => void;
  onAuthenticated?: () => void;
}

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.29V6.61H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l4 3.1C6.23 6.87 8.88 4.76 12 4.76Z"
      />
    </svg>
  );
}

function AccountAvatar({
  photoUrl,
  displayName,
  active,
}: {
  photoUrl: string | null;
  displayName: string;
  active?: boolean;
}) {
  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={displayName}
        referrerPolicy="no-referrer"
        className={`w-9 h-9 rounded-full object-cover shrink-0 border ${
          active ? 'border-emerald-500/50' : 'border-zinc-700'
        }`}
      />
    );
  }
  const initial = (displayName.trim()[0] || 'U').toUpperCase();
  return (
    <div
      className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 border ${
        active
          ? 'bg-emerald-500/20 border-emerald-500/35 text-emerald-300'
          : 'bg-zinc-800 border-zinc-700 text-zinc-200'
      }`}
    >
      {active ? <CheckCircle2 className="w-4 h-4" /> : initial}
    </div>
  );
}

export function AccessTokenModal({ onClose, onAuthenticated }: AccessTokenModalProps) {
  const [authSnap, setAuthSnap] = useState<AuthSnapshot>(() => getAuthSnapshot());
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountSummary[]>(() =>
    getSavedAccounts()
  );
  const [serverStatus, setServerStatus] = useState<AuthStatusSnapshot | null>(null);
  const [pendingActionKey, setPendingActionKey] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [showPasscodeFallback, setShowPasscodeFallback] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [submittingPasscode, setSubmittingPasscode] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsubAuth = subscribeAuthState((_authed, snap) => {
      setAuthSnap(snap);
    });
    const unsubSaved = subscribeSavedAccounts((list) => {
      setSavedAccounts(list);
    });
    void fetchAuthStatus().then(setServerStatus);
    return () => {
      unsubAuth();
      unsubSaved();
    };
  }, []);

  const handleGoogleSignIn = async (
    actionKey: string,
    options?: GoogleSignInOptions,
    closeAfterSuccess = true
  ) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setPendingActionKey(actionKey);
    try {
      const signedInUser = await signInWithGoogleAccount(options);
      const label = signedInUser.email || signedInUser.displayName;
      setSuccessMsg(`已登录账号：${label}`);
      onAuthenticated?.();
      if (closeAfterSuccess) {
        window.setTimeout(() => {
          onClose();
        }, 450);
      }
    } catch (err: unknown) {
      setErrorMsg(formatGoogleAuthError(err));
    } finally {
      setPendingActionKey(null);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await signOutAccount();
      const next = await fetchAuthStatus();
      setServerStatus(next);
    } finally {
      setSigningOut(false);
    }
  };

  const handlePasscodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = passcode.trim();
    if (!trimmed) {
      setErrorMsg('请输入访问口令。');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmittingPasscode(true);
    try {
      const res = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || '口令验证失败，请重试。');
      }
      if (typeof data?.token === 'string' && data.token) {
        setApiSessionToken(data.token, { method: 'passcode', user: null });
      }
      setPasscode('');
      setSuccessMsg('口令验证成功，已解锁全部 AI 功能！');
      onAuthenticated?.();
      window.setTimeout(() => {
        onClose();
      }, 450);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '口令验证失败，请重试。');
    } finally {
      setSubmittingPasscode(false);
    }
  };

  const currentlyAuthed = authSnap.authenticated;
  const user = authSnap.user;
  const isBusy = pendingActionKey !== null || signingOut;
  const otherSavedAccounts = savedAccounts.filter((acc) => acc.uid !== user?.uid);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clipflow-auth-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#12151D] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
              {currentlyAuthed ? (
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              ) : (
                <UserCheck className="w-4 h-4" />
              )}
            </div>
            <div>
              <h2 id="clipflow-auth-modal-title" className="text-sm font-semibold text-zinc-100">
                {currentlyAuthed ? '多账号管理与切换' : '登录 ClipFlow 账号'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {currentlyAuthed
                  ? '支持任意 Google 账号一键登录与随时切换'
                  : '支持多 Google 账号一键登录，自动同步身份令牌'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
            aria-label="关闭窗口"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {currentlyAuthed ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3.5 flex items-center gap-3">
                <AccountAvatar
                  photoUrl={user?.photoUrl ?? null}
                  displayName={user?.displayName || '管理员口令会话'}
                  active
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-zinc-100 truncate">
                      {user?.displayName || '管理员口令会话'}
                    </span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 shrink-0">
                      当前使用
                    </span>
                  </div>
                  <div className="text-xs text-zinc-400 truncate mt-0.5">
                    {user?.email || '当前通过服务端访问口令认证'}
                  </div>
                </div>
              </div>

              {otherSavedAccounts.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-zinc-400">
                    快速切换其他已登录账号
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {otherSavedAccounts.map((acc) => {
                      const actionKey = `switch:${acc.uid}`;
                      const switchingThis = pendingActionKey === actionKey;
                      return (
                        <div
                          key={acc.uid}
                          className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-[#0D1017] px-3 py-2 hover:border-zinc-700 transition-colors"
                        >
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleGoogleSignIn(
                                actionKey,
                                { loginHint: acc.email, forceAccountPicker: false },
                                true
                              )
                            }
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left disabled:opacity-60"
                          >
                            <AccountAvatar
                              photoUrl={acc.photoUrl}
                              displayName={acc.displayName}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-zinc-100 truncate">
                                {acc.displayName}
                              </div>
                              {acc.email && (
                                <div className="text-[11px] text-zinc-400 truncate">
                                  {acc.email}
                                </div>
                              )}
                            </div>
                            <span className="text-[11px] font-medium text-rose-300 shrink-0 flex items-center gap-1">
                              {switchingThis ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <ArrowLeftRight className="w-3 h-3" />
                              )}
                              <span>{switchingThis ? '切换中' : '切换'}</span>
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => removeSavedAccount(acc.uid)}
                            title="从快捷列表移除"
                            aria-label={`移除 ${acc.email || acc.displayName}`}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/90 transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void handleGoogleSignIn(
                    'add-account',
                    { forceAccountPicker: true },
                    true
                  )
                }
                className="w-full py-2.5 px-3.5 rounded-xl border border-zinc-700 bg-zinc-900/90 hover:bg-zinc-800 disabled:opacity-60 text-xs font-medium text-zinc-100 flex items-center justify-center gap-2 transition-colors"
              >
                {pendingActionKey === 'add-account' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-zinc-300" />
                ) : (
                  <UserPlus className="w-4 h-4 text-rose-400" />
                )}
                <span>
                  {pendingActionKey === 'add-account'
                    ? '正在打开 Google 账号选择器...'
                    : '切换或添加其他 Google 账号'}
                </span>
              </button>

              {errorMsg && (
                <div className="rounded-lg border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-200 leading-relaxed">
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200 leading-relaxed">
                  {successMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleSignOut()}
                  className="px-3.5 py-2 rounded-lg border border-zinc-700 text-xs font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-50 flex items-center gap-1.5 transition-colors"
                >
                  {signingOut ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                  <span>退出登录</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors"
                >
                  继续剪辑
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {savedAccounts.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-zinc-400">
                    最近使用的账号（点击一键登录）
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {savedAccounts.map((acc) => {
                      const actionKey = `quick:${acc.uid}`;
                      const signingThis = pendingActionKey === actionKey;
                      return (
                        <div
                          key={acc.uid}
                          className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-[#0D1017] px-3 py-2 hover:border-zinc-700 transition-colors"
                        >
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleGoogleSignIn(
                                actionKey,
                                { loginHint: acc.email, forceAccountPicker: false },
                                true
                              )
                            }
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left disabled:opacity-60"
                          >
                            <AccountAvatar
                              photoUrl={acc.photoUrl}
                              displayName={acc.displayName}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-zinc-100 truncate">
                                {acc.displayName}
                              </div>
                              {acc.email && (
                                <div className="text-[11px] text-zinc-400 truncate">
                                  {acc.email}
                                </div>
                              )}
                            </div>
                            <span className="text-[11px] font-medium text-rose-300 shrink-0">
                              {signingThis ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                '一键登录'
                              )}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => removeSavedAccount(acc.uid)}
                            title="从快捷列表移除"
                            aria-label={`移除 ${acc.email || acc.displayName}`}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/90 transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void handleGoogleSignIn(
                    'google-primary',
                    { forceAccountPicker: true },
                    true
                  )
                }
                className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-zinc-100 active:bg-zinc-200 disabled:opacity-60 text-zinc-900 text-sm font-semibold flex items-center justify-center gap-2.5 shadow-sm transition-colors"
              >
                {pendingActionKey === 'google-primary' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-zinc-700" />
                ) : (
                  <GoogleMark />
                )}
                <span>
                  {pendingActionKey === 'google-primary'
                    ? '正在连接 Google 登录...'
                    : savedAccounts.length > 0
                      ? '使用其他 Google 账号登录'
                      : '使用 Google 账号一键登录'}
                </span>
              </button>

              <p className="text-[11px] text-zinc-400 leading-relaxed text-center">
                支持任意 Google 账号登录，系统会自动保存常用账号快捷入口并刷新安全令牌。
              </p>

              {errorMsg && (
                <div className="rounded-lg border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-200 leading-relaxed">
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200 leading-relaxed">
                  {successMsg}
                </div>
              )}

              {serverStatus?.envConfigured && (
                <div className="pt-2 border-t border-zinc-800/80">
                  <button
                    type="button"
                    onClick={() => setShowPasscodeFallback((prev) => !prev)}
                    className="w-full flex items-center justify-between text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors"
                  >
                    <span className="flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>高级：使用服务端管理员口令</span>
                    </span>
                    {showPasscodeFallback ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {showPasscodeFallback && (
                    <form onSubmit={handlePasscodeSubmit} className="mt-3 space-y-2.5">
                      <div className="relative">
                        <Lock className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="password"
                          aria-label="访问令牌"
                          autoComplete="current-password"
                          value={passcode}
                          onChange={(e) => setPasscode(e.target.value)}
                          placeholder="输入 ADMIN_ACCESS_TOKEN"
                          className="w-full rounded-lg bg-[#0B0E14] border border-zinc-700 focus:border-rose-500 pl-9 pr-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={submittingPasscode}
                        className="w-full py-2 px-3 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        {submittingPasscode && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>验证口令</span>
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
