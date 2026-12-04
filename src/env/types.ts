import type {
  AvatarCompressionOptions,
  CompressedAvatarResult,
} from '../domain/avatar';

export interface Clock {
  now(): Date;
  subscribe?(listener: () => void): () => void;
}

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type FetchFn = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export type AvatarCompressorFn = (
  file: File,
  options?: AvatarCompressionOptions,
) => Promise<CompressedAvatarResult>;

export interface AppEnvironment {
  clock: Clock;
  storage: StorageAdapter;
  fetch: FetchFn;
  localTimeZone?: string;
  compressAvatar?: AvatarCompressorFn;
  /** Optional debounce delay (ms) for automatic Gist pushes after local edits */
  syncDebounceMs?: number;
}
