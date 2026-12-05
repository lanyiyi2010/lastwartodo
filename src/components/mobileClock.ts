import type { StorageAdapter } from '../env/types';

export type MobileClockMode = 'countdown' | 'server' | 'local';

export const MOBILE_CLOCK_MODE_STORAGE_KEY = 'lastwar_mobile_clock_mode_v1';

const MOBILE_CLOCK_ORDER: readonly MobileClockMode[] = [
  'countdown',
  'server',
  'local',
];

export function loadMobileClockMode(storage: StorageAdapter): MobileClockMode {
  try {
    const raw = storage.getItem(MOBILE_CLOCK_MODE_STORAGE_KEY);
    if (raw === 'countdown' || raw === 'server' || raw === 'local') {
      return raw;
    }
  } catch {
    // Fallback cleanly to default countdown mode
  }
  return 'countdown';
}

export function saveMobileClockMode(
  storage: StorageAdapter,
  mode: MobileClockMode,
): void {
  try {
    storage.setItem(MOBILE_CLOCK_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

export function cycleMobileClockMode(mode: MobileClockMode): MobileClockMode {
  const index = MOBILE_CLOCK_ORDER.indexOf(mode);
  return MOBILE_CLOCK_ORDER[(index + 1) % MOBILE_CLOCK_ORDER.length];
}
