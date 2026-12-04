import { Eye, EyeOff, Lock } from 'lucide-react';
import { type FormEvent, Suspense, lazy, useEffect, useState } from 'react';
import {
  NEUTRAL_APP_TITLE,
  UNLOCKED_APP_TITLE,
  clearDeviceUnlock,
  isDeviceUnlocked,
  markDeviceUnlocked,
  normalizeExpectedPasscodeHash,
  verifyAccessPasscode,
} from '../domain/accessGate';
import type { AppEnvironment, StorageAdapter } from '../env/types';

// Lazy-load the full application chunk so unauthenticated visitors never load or render app UI
const LazyApp = lazy(() =>
  import('../App').then((module) => ({ default: module.App })),
);

function getDefaultSessionStorage(): StorageAdapter | undefined {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Ignore restricted sessionStorage contexts
  }
  return undefined;
}

export interface AccessGateProps {
  env: AppEnvironment;
  expectedPasscodeHash?: string;
  sessionStorageAdapter?: StorageAdapter;
}

export function AccessGate({
  env,
  expectedPasscodeHash,
  sessionStorageAdapter,
}: AccessGateProps) {
  const normalizedHash = normalizeExpectedPasscodeHash(expectedPasscodeHash);
  const effectiveSessionStorage =
    sessionStorageAdapter ?? getDefaultSessionStorage();

  const [unlocked, setUnlocked] = useState<boolean>(() =>
    normalizedHash
      ? isDeviceUnlocked(env.storage, normalizedHash, effectiveSessionStorage)
      : true,
  );
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }
    document.title = unlocked ? UNLOCKED_APP_TITLE : NEUTRAL_APP_TITLE;
  }, [unlocked]);

  const handleLock = () => {
    clearDeviceUnlock(env.storage, effectiveSessionStorage);
    setPasscode('');
    setErrorMessage(null);
    setUnlocked(false);
  };

  if (!normalizedHash || unlocked) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#090e17] text-xs text-slate-400">
            Loading...
          </div>
        }
      >
        <LazyApp
          env={env}
          onLockAccessGate={normalizedHash ? handleLock : undefined}
        />
      </Suspense>
    );
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!passcode || submitting) {
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const ok = await verifyAccessPasscode(passcode, normalizedHash);
      if (!ok) {
        setErrorMessage('访问口令不正确，请重试。');
        return;
      }
      markDeviceUnlocked(
        env.storage,
        normalizedHash,
        rememberDevice,
        env.clock.now(),
        effectiveSessionStorage,
      );
      setPasscode('');
      setUnlocked(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main
      data-testid="access-gate-screen"
      className="flex min-h-screen items-center justify-center bg-[#090e17] px-4 py-10 text-slate-100"
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#111927] p-6 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-[#172234] text-slate-200">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-3 text-lg font-semibold tracking-tight text-slate-100">
            Workspace
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            请输入访问口令以继续
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="access-gate-passcode"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              访问口令
            </label>
            <div className="relative">
              <input
                id="access-gate-passcode"
                type={showPasscode ? 'text' : 'password'}
                autoComplete="current-password"
                autoFocus
                value={passcode}
                onChange={(event) => {
                  setPasscode(event.target.value);
                  if (errorMessage) {
                    setErrorMessage(null);
                  }
                }}
                placeholder="输入口令"
                className="w-full rounded-xl border border-slate-700 bg-[#0b111a] py-2.5 pl-3.5 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((prev) => !prev)}
                aria-label={showPasscode ? '隐藏口令' : '显示口令'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:text-slate-200"
              >
                {showPasscode ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={rememberDevice}
              onChange={(event) => setRememberDevice(event.target.checked)}
              className="h-4 w-4 rounded border-slate-600 accent-sky-400"
            />
            <span>记住此设备（下次打开无需输入口令）</span>
          </label>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
            >
              {errorMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={!passcode || submitting}
            className="w-full rounded-xl bg-slate-100 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submitting ? '验证中...' : '进入'}
          </button>
        </form>
      </div>
    </main>
  );
}
