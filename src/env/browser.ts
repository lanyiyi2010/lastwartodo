import { compressAvatarFileInBrowser } from '../domain/avatar';
import type { AppEnvironment, Clock, FetchFn, StorageAdapter } from './types';

export function createBrowserClock(intervalMs = 1000): Clock {
  return {
    now: () => new Date(),
    subscribe(listener: () => void) {
      const id = window.setInterval(listener, intervalMs);
      return () => window.clearInterval(id);
    },
  };
}

export function createBrowserStorage(): StorageAdapter {
  const memoryFallback = new Map<string, string>();

  return {
    getItem(key: string): string | null {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return memoryFallback.get(key) ?? null;
      }
    },
    setItem(key: string, value: string): void {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        memoryFallback.set(key, value);
      }
    },
    removeItem(key: string): void {
      try {
        window.localStorage.removeItem(key);
      } catch {
        memoryFallback.delete(key);
      }
    },
  };
}

export function createBrowserFetch(): FetchFn {
  return (input, init) => window.fetch(input, init);
}

export function createBrowserEnvironment(): AppEnvironment {
  return {
    clock: createBrowserClock(),
    storage: createBrowserStorage(),
    fetch: createBrowserFetch(),
    compressAvatar: compressAvatarFileInBrowser,
  };
}
