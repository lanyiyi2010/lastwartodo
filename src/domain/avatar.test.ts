import { describe, expect, it } from 'vitest';
import {
  AVATAR_MAX_BYTES,
  AVATAR_MAX_DIMENSION,
  compressImageToBudget,
  computeContainedDimensions,
  estimateDataUrlByteSize,
  formatServerLabel,
  isValidAvatarUrl,
  isValidUploadedAvatarDataUrl,
  parseServerId,
  sanitizeProfileAvatar,
} from './avatar';

describe('Avatar utilities & client-side compression budget', () => {
  it('caps large image dimensions while preserving aspect ratio and leaves small images unscaled', () => {
    expect(computeContainedDimensions(1920, 1080, 128)).toEqual({
      width: 128,
      height: 72,
    });
    expect(computeContainedDimensions(600, 1200, 128)).toEqual({
      width: 64,
      height: 128,
    });
    expect(computeContainedDimensions(96, 80, 128)).toEqual({
      width: 96,
      height: 80,
    });
  });

  it('iteratively lowers quality and dimensions so compressed avatars stay within maxBytes and maxDimension', () => {
    const attempts: Array<{ width: number; height: number; quality: number; mimeType: string }> = [];

    const result = compressImageToBudget(
      2400,
      1800,
      (width, height, mimeType, quality) => {
        attempts.push({ width, height, quality, mimeType });
        // Simulate a heavy image that only drops under 10 KB at lower quality/scale
        const bytes = Math.round(width * height * quality * 3.5);
        const base64Length = Math.ceil((bytes * 4) / 3 / 4) * 4;
        return `data:${mimeType};base64,${'A'.repeat(base64Length)}`;
      },
      { maxDimension: AVATAR_MAX_DIMENSION, maxBytes: 10 * 1024 },
    );

    expect(result.width).toBeLessThanOrEqual(AVATAR_MAX_DIMENSION);
    expect(result.height).toBeLessThanOrEqual(AVATAR_MAX_DIMENSION);
    expect(result.byteSize).toBeLessThanOrEqual(10 * 1024);
    expect(attempts.length).toBeGreaterThan(1);
    expect(isValidUploadedAvatarDataUrl(result.dataUrl)).toBe(true);
  });

  it('throws a descriptive error if encoded payload can never fit under the byte budget', () => {
    expect(() =>
      compressImageToBudget(
        1024,
        1024,
        (_w, _h, mimeType) => `data:${mimeType};base64,${'A'.repeat(100_000)}`,
        { maxDimension: 128, maxBytes: 4096 },
      ),
    ).toThrow(/超出体积上限/);
  });

  it('validates external avatar URLs and rejects unsafe protocols', () => {
    expect(isValidAvatarUrl('https://cdn.example.com/commander.png')).toBe(true);
    expect(isValidAvatarUrl('http://example.com/avatar.jpg')).toBe(true);
    expect(isValidAvatarUrl('javascript:alert(1)')).toBe(false);
    expect(isValidAvatarUrl('data:image/png;base64,AAAA')).toBe(false);
    expect(isValidAvatarUrl('not-a-url')).toBe(false);
  });

  it('enforces payload size cap when validating or sanitizing uploaded avatar data URLs', () => {
    const smallDataUrl = `data:image/webp;base64,${'A'.repeat(400)}`;
    expect(estimateDataUrlByteSize(smallDataUrl)).toBe(300);
    expect(isValidUploadedAvatarDataUrl(smallDataUrl)).toBe(true);
    expect(sanitizeProfileAvatar({ kind: 'upload', dataUrl: smallDataUrl })).toEqual({
      kind: 'upload',
      dataUrl: smallDataUrl,
    });

    const oversizedChars = Math.ceil(((AVATAR_MAX_BYTES + 4096) * 4) / 3 / 4) * 4;
    const oversizedDataUrl = `data:image/jpeg;base64,${'A'.repeat(oversizedChars)}`;
    expect(isValidUploadedAvatarDataUrl(oversizedDataUrl)).toBe(false);
    expect(sanitizeProfileAvatar({ kind: 'upload', dataUrl: oversizedDataUrl })).toEqual({
      kind: 'preset',
      presetId: 'commander',
    });
  });

  it('parses and formats Last War home Server numbers consistently', () => {
    expect(parseServerId(105)).toBe(105);
    expect(parseServerId('105')).toBe(105);
    expect(parseServerId('#105')).toBe(105);
    expect(parseServerId('State#105')).toBe(105);
    expect(parseServerId('')).toBeUndefined();
    expect(parseServerId('0')).toBeUndefined();
    expect(parseServerId('-12')).toBeUndefined();
    expect(parseServerId('abc')).toBeUndefined();
    expect(formatServerLabel(105)).toBe('State#105');
  });
});
