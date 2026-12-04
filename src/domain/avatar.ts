import type { PresetAvatarId, ProfileAvatar } from './types';

export const AVATAR_MAX_DIMENSION = 128;
export const AVATAR_MAX_BYTES = 32 * 1024; // 32 KB cap to keep localStorage & Gist payloads compact
export const MAX_SERVER_ID = 99_999;

export interface PresetAvatarDefinition {
  id: PresetAvatarId;
  label: string;
  shortLabel: string;
  accentClass: string;
  bgClass: string;
  borderClass: string;
}

export const PRESET_AVATARS: readonly PresetAvatarDefinition[] = [
  {
    id: 'commander',
    label: '指挥官护盾',
    shortLabel: '指挥官',
    accentClass: 'text-cyan-400',
    bgClass: 'bg-cyan-500/15',
    borderClass: 'border-cyan-400/40',
  },
  {
    id: 'tank',
    label: '装甲坦克师',
    shortLabel: '坦克',
    accentClass: 'text-emerald-400',
    bgClass: 'bg-emerald-500/15',
    borderClass: 'border-emerald-400/40',
  },
  {
    id: 'aircraft',
    label: '空军突击队',
    shortLabel: '空军',
    accentClass: 'text-sky-400',
    bgClass: 'bg-sky-500/15',
    borderClass: 'border-sky-400/40',
  },
  {
    id: 'missile',
    label: '导弹炮兵营',
    shortLabel: '导弹',
    accentClass: 'text-rose-400',
    bgClass: 'bg-rose-500/15',
    borderClass: 'border-rose-400/40',
  },
  {
    id: 'radar',
    label: '雷达侦察站',
    shortLabel: '侦察',
    accentClass: 'text-indigo-400',
    bgClass: 'bg-indigo-500/15',
    borderClass: 'border-indigo-400/40',
  },
  {
    id: 'flame',
    label: '末日突击手',
    shortLabel: '突击',
    accentClass: 'text-orange-400',
    bgClass: 'bg-orange-500/15',
    borderClass: 'border-orange-400/40',
  },
  {
    id: 'crown',
    label: '盟主统帅',
    shortLabel: '盟主',
    accentClass: 'text-amber-400',
    bgClass: 'bg-amber-500/15',
    borderClass: 'border-amber-400/40',
  },
  {
    id: 'star',
    label: '闪亮猎手',
    shortLabel: '猎手',
    accentClass: 'text-yellow-300',
    bgClass: 'bg-yellow-500/15',
    borderClass: 'border-yellow-400/40',
  },
] as const;

export const DEFAULT_PRESET_AVATAR_ID: PresetAvatarId = 'commander';

export function createDefaultAvatar(
  presetId: PresetAvatarId = DEFAULT_PRESET_AVATAR_ID,
): ProfileAvatar {
  return { kind: 'preset', presetId };
}

export function isPresetAvatarId(value: unknown): value is PresetAvatarId {
  return (
    typeof value === 'string' &&
    PRESET_AVATARS.some((preset) => preset.id === value)
  );
}

export function getPresetAvatarDefinition(
  presetId: PresetAvatarId,
): PresetAvatarDefinition {
  return (
    PRESET_AVATARS.find((preset) => preset.id === presetId) ?? PRESET_AVATARS[0]
  );
}

export function isValidAvatarUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function estimateDataUrlByteSize(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    return dataUrl.length;
  }
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  if (header.includes(';base64')) {
    const padding = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((body.length * 3) / 4) - padding);
  }
  return new TextEncoder().encode(decodeURIComponent(body)).length;
}

export function isValidUploadedAvatarDataUrl(
  raw: string,
  maxBytes: number = AVATAR_MAX_BYTES,
): boolean {
  if (typeof raw !== 'string') {
    return false;
  }
  if (!/^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/i.test(raw)) {
    return false;
  }
  return estimateDataUrlByteSize(raw) <= maxBytes;
}

export function sanitizeProfileAvatar(raw: unknown): ProfileAvatar {
  if (typeof raw !== 'object' || raw === null) {
    return createDefaultAvatar();
  }
  const record = raw as Record<string, unknown>;
  if (record.kind === 'preset' && isPresetAvatarId(record.presetId)) {
    return { kind: 'preset', presetId: record.presetId };
  }
  if (record.kind === 'url' && typeof record.url === 'string' && isValidAvatarUrl(record.url)) {
    return { kind: 'url', url: record.url.trim() };
  }
  if (
    record.kind === 'upload' &&
    typeof record.dataUrl === 'string' &&
    isValidUploadedAvatarDataUrl(record.dataUrl)
  ) {
    return { kind: 'upload', dataUrl: record.dataUrl };
  }
  return createDefaultAvatar();
}

export function parseServerId(raw: string | number | undefined | null): number | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw) || raw < 1 || raw > MAX_SERVER_ID) {
      return undefined;
    }
    return raw;
  }
  const cleaned = raw.trim().replace(/^state\s*#?/i, '').replace(/^#/, '').trim();
  if (!cleaned) {
    return undefined;
  }
  if (!/^\d+$/.test(cleaned)) {
    return undefined;
  }
  const parsed = Number.parseInt(cleaned, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_SERVER_ID) {
    return undefined;
  }
  return parsed;
}

export function formatServerLabel(serverId: number): string {
  return `State#${serverId}`;
}

export interface ImageDimensions {
  width: number;
  height: number;
}

export function computeContainedDimensions(
  sourceWidth: number,
  sourceHeight: number,
  maxDimension: number = AVATAR_MAX_DIMENSION,
): ImageDimensions {
  const safeMax = Math.max(16, Math.round(maxDimension));
  const safeW = Math.max(1, Math.round(sourceWidth));
  const safeH = Math.max(1, Math.round(sourceHeight));

  if (safeW <= safeMax && safeH <= safeMax) {
    return { width: safeW, height: safeH };
  }

  const scale = safeMax / Math.max(safeW, safeH);
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

export interface AvatarCompressionOptions {
  maxDimension?: number;
  maxBytes?: number;
}

export interface CompressedAvatarResult {
  dataUrl: string;
  width: number;
  height: number;
  byteSize: number;
  mimeType: string;
}

export type CanvasFrameEncoder = (
  width: number,
  height: number,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number,
) => string;

const QUALITY_STEPS = [0.84, 0.72, 0.6, 0.48, 0.36, 0.25] as const;
const DIMENSION_SCALE_STEPS = [1, 0.75, 0.5] as const;

export function compressImageToBudget(
  sourceWidth: number,
  sourceHeight: number,
  encodeFrame: CanvasFrameEncoder,
  options: AvatarCompressionOptions = {},
): CompressedAvatarResult {
  const maxDimension = Math.max(32, Math.round(options.maxDimension ?? AVATAR_MAX_DIMENSION));
  const maxBytes = Math.max(2048, Math.round(options.maxBytes ?? AVATAR_MAX_BYTES));

  const mimeCandidates: readonly ('image/webp' | 'image/jpeg')[] = [
    'image/webp',
    'image/jpeg',
  ];

  let smallestCandidate: CompressedAvatarResult | null = null;

  for (const dimScale of DIMENSION_SCALE_STEPS) {
    const targetMaxDim = Math.max(32, Math.round(maxDimension * dimScale));
    const { width, height } = computeContainedDimensions(
      sourceWidth,
      sourceHeight,
      targetMaxDim,
    );

    for (const quality of QUALITY_STEPS) {
      for (const mimeType of mimeCandidates) {
        const dataUrl = encodeFrame(width, height, mimeType, quality);
        if (!dataUrl || !dataUrl.startsWith('data:image/')) {
          continue;
        }
        // Some browsers silently fall back from image/webp to image/png; detect actual mime
        const actualMimeMatch = /^data:(image\/[a-zA-Z0-9.+-]+);base64,/i.exec(dataUrl);
        const actualMime = actualMimeMatch ? actualMimeMatch[1].toLowerCase() : mimeType;
        const byteSize = estimateDataUrlByteSize(dataUrl);

        const candidate: CompressedAvatarResult = {
          dataUrl,
          width,
          height,
          byteSize,
          mimeType: actualMime,
        };

        if (!smallestCandidate || candidate.byteSize < smallestCandidate.byteSize) {
          smallestCandidate = candidate;
        }

        if (byteSize <= maxBytes) {
          return candidate;
        }
      }
    }
  }

  if (smallestCandidate && smallestCandidate.byteSize <= maxBytes) {
    return smallestCandidate;
  }

  throw new Error(
    `图片压缩后仍超出体积上限（上限 ${Math.round(maxBytes / 1024)} KB），请更换更小的图片。`,
  );
}

function loadImageFromFile(file: File): Promise<{
  source: HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('无法解析所选图片，请确认文件未损坏。'));
    };
    img.src = objectUrl;
  });
}

export async function compressAvatarFileInBrowser(
  file: File,
  options: AvatarCompressionOptions = {},
): Promise<CompressedAvatarResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('请选择有效的图片文件（PNG / JPG / WebP / GIF）。');
  }

  const loaded = await loadImageFromFile(file);
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('当前浏览器不支持 Canvas 图像压缩。');
    }

    return compressImageToBudget(
      loaded.width,
      loaded.height,
      (width, height, mimeType, quality) => {
        canvas.width = width;
        canvas.height = height;
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(loaded.source, 0, 0, width, height);
        return canvas.toDataURL(mimeType, quality);
      },
      options,
    );
  } finally {
    loaded.cleanup();
  }
}
