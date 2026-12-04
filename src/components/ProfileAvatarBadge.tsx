import {
  Crown,
  Flame,
  Radar,
  Rocket,
  Shield,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { getPresetAvatarDefinition } from '../domain/avatar';
import type { PresetAvatarId, ProfileAvatar } from '../domain/types';

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg';

interface ProfileAvatarBadgeProps {
  avatar: ProfileAvatar;
  name: string;
  size?: AvatarSize;
  className?: string;
}

const SIZE_CLASSES: Record<AvatarSize, { box: string; icon: string }> = {
  xs: { box: 'h-6 w-6 rounded-md', icon: 'h-3.5 w-3.5' },
  sm: { box: 'h-7 w-7 rounded-lg', icon: 'h-4 w-4' },
  md: { box: 'h-9 w-9 rounded-xl', icon: 'h-4 w-4' },
  lg: { box: 'h-14 w-14 rounded-2xl', icon: 'h-7 w-7' },
};

function TankSvg({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M9 9h6l2 3H7l2-3Z" />
      <path d="M15 10h6" />
      <rect x="3" y="12" width="18" height="6" rx="3" />
      <circle cx="7" cy="15" r="1" />
      <circle cx="12" cy="15" r="1" />
      <circle cx="17" cy="15" r="1" />
    </svg>
  );
}

function AircraftSvg({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 2L14.5 9.5L21 13V15.5L14.5 13.5L14 19L17 21V22L12 20.5L7 22V21L10 19L9.5 13.5L3 15.5V13L9.5 9.5L12 2Z" />
    </svg>
  );
}

export function PresetAvatarGlyph({
  presetId,
  className,
}: {
  presetId: PresetAvatarId;
  className: string;
}) {
  switch (presetId) {
    case 'tank':
      return <TankSvg className={className} />;
    case 'aircraft':
      return <AircraftSvg className={className} />;
    case 'missile':
      return <Rocket className={className} aria-hidden="true" />;
    case 'radar':
      return <Radar className={className} aria-hidden="true" />;
    case 'flame':
      return <Flame className={className} aria-hidden="true" />;
    case 'crown':
      return <Crown className={className} aria-hidden="true" />;
    case 'star':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'commander':
    default:
      return <Shield className={className} aria-hidden="true" />;
  }
}

export function ProfileAvatarBadge({
  avatar,
  name,
  size = 'md',
  className = '',
}: ProfileAvatarBadgeProps) {
  const imageSrc =
    avatar.kind === 'url'
      ? avatar.url
      : avatar.kind === 'upload'
        ? avatar.dataUrl
        : null;

  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [imageSrc]);

  const dimensions = SIZE_CLASSES[size];

  if (imageSrc && !imageFailed) {
    return (
      <span
        data-avatar-kind={avatar.kind}
        className={`inline-flex shrink-0 overflow-hidden border border-[var(--border-accent)] bg-[var(--bg-surface-elevated)] shadow-xs ${dimensions.box} ${className}`}
      >
        <img
          src={imageSrc}
          alt={`${name} 头像`}
          onError={() => setImageFailed(true)}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  const presetId: PresetAvatarId =
    avatar.kind === 'preset' ? avatar.presetId : 'commander';
  const preset = getPresetAvatarDefinition(presetId);

  return (
    <span
      data-avatar-kind={avatar.kind === 'preset' ? 'preset' : 'fallback'}
      data-preset-id={preset.id}
      className={`inline-flex shrink-0 items-center justify-center border ${preset.borderClass} ${preset.bgClass} ${preset.accentClass} ${dimensions.box} ${className}`}
    >
      <PresetAvatarGlyph presetId={preset.id} className={dimensions.icon} />
    </span>
  );
}
