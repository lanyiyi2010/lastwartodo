import {
  type AvatarCompressionOptions,
  type CompressedAvatarResult,
  compressImageToBudget,
} from '../domain/avatar';
import type {
  AppEnvironment,
  AvatarCompressorFn,
  Clock,
  FetchFn,
  StorageAdapter,
} from '../env/types';

export interface FakeClock extends Clock {
  setNow(instant: string | number | Date): void;
  advanceBy(ms: number): void;
}

export function createFakeClock(
  initialInstant: string | number | Date = '2026-06-15T01:30:00.000Z',
): FakeClock {
  let currentMs = new Date(initialInstant).getTime();
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  return {
    now: () => new Date(currentMs),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setNow(instant: string | number | Date) {
      currentMs = new Date(instant).getTime();
      notify();
    },
    advanceBy(ms: number) {
      currentMs += ms;
      notify();
    },
  };
}

export function createMemoryStorage(
  initialEntries: Record<string, string> = {},
): StorageAdapter {
  const store = new Map<string, string>(Object.entries(initialEntries));

  return {
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

export function createStubFetch(handler?: FetchFn): FetchFn {
  return (input, init) => {
    if (handler) {
      return handler(input, init);
    }
    return Promise.reject(
      new Error(`Unexpected network request in test environment: ${String(input)}`),
    );
  };
}

export function createStubAvatarCompressor(
  customCompressor?: AvatarCompressorFn,
): AvatarCompressorFn {
  if (customCompressor) {
    return customCompressor;
  }

  return async (
    file: File,
    options?: AvatarCompressionOptions,
  ): Promise<CompressedAvatarResult> => {
    if (!file.type.startsWith('image/')) {
      throw new Error('请选择有效的图片文件（PNG / JPG / WebP / GIF）。');
    }

    // Deterministic simulated source image dimensions (e.g. 1200x900 photo) run through the real budget pipeline
    const sourceWidth = 1200;
    const sourceHeight = 900;
    const complexityScale = Math.max(1, Math.min(8, Math.ceil(file.size / 40_000)));

    return compressImageToBudget(
      sourceWidth,
      sourceHeight,
      (width, height, mimeType, quality) => {
        const estimatedPayloadBytes = Math.max(
          120,
          Math.round(width * height * quality * 0.28 * complexityScale),
        );
        const base64Chars = Math.ceil((estimatedPayloadBytes * 4) / 3);
        const alignedLength = Math.ceil(base64Chars / 4) * 4;
        const payload = 'A'.repeat(alignedLength);
        return `data:${mimeType};base64,${payload}`;
      },
      options,
    );
  };
}

export interface TestEnvironmentOptions {
  initialNow?: string | number | Date;
  initialStorage?: Record<string, string>;
  fetchHandler?: FetchFn;
  localTimeZone?: string;
  compressAvatar?: AvatarCompressorFn;
  syncDebounceMs?: number;
}

export interface TestEnvironment extends AppEnvironment {
  clock: FakeClock;
}

export function createTestEnvironment(
  options: TestEnvironmentOptions = {},
): TestEnvironment {
  return {
    clock: createFakeClock(options.initialNow),
    storage: createMemoryStorage(options.initialStorage),
    fetch: createStubFetch(options.fetchHandler),
    localTimeZone: options.localTimeZone ?? 'Asia/Shanghai',
    compressAvatar: createStubAvatarCompressor(options.compressAvatar),
    ...(options.syncDebounceMs !== undefined
      ? { syncDebounceMs: options.syncDebounceMs }
      : {}),
  };
}
