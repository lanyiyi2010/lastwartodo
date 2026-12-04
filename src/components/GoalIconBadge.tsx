import { useEffect, useState } from 'react';
import { getGoalPresetIconDefinition } from '../domain/goals';
import type { GoalIcon, GoalPresetIconId } from '../domain/types';

type BadgeSize = 'xs' | 'sm' | 'md' | 'lg';

const SIZE_CLASSES: Record<BadgeSize, { box: string; icon: string }> = {
  xs: { box: 'h-7 w-7 rounded-lg', icon: 'h-3.5 w-3.5' },
  sm: { box: 'h-9 w-9 rounded-xl', icon: 'h-4 w-4' },
  md: { box: 'h-11 w-11 rounded-xl', icon: 'h-5 w-5' },
  lg: { box: 'h-14 w-14 rounded-2xl', icon: 'h-7 w-7' },
};

export function GoalPresetIconSvg({
  presetId,
  className,
}: {
  presetId: GoalPresetIconId;
  className: string;
}) {
  switch (presetId) {
    case 'hero-star':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M12 2.5l2.8 5.7 6.3.9-4.5 4.4 1.1 6.2L12 16.8 6.3 19.7l1.1-6.2-4.5-4.4 6.3-.9L12 2.5z" />
          <circle cx="12" cy="11.5" r="2.2" fill="currentColor" opacity="0.35" />
        </svg>
      );
    case 'hq-base':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M3 20h18" />
          <path d="M5 20V9l7-5 7 5v11" />
          <path d="M9 20v-6h6v6" />
          <path d="M12 4V2" />
          <path d="M9 10h6" />
        </svg>
      );
    case 'tech-lab':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M9 3h6" />
          <path d="M10 3v5.2L4.8 17.5A2 2 0 0 0 6.5 20.5h11a2 2 0 0 0 1.7-3L14 8.2V3" />
          <path d="M7.5 15h9" />
          <circle cx="10.5" cy="17.5" r="0.9" fill="currentColor" />
          <circle cx="14" cy="17" r="1.1" fill="currentColor" />
        </svg>
      );
    case 'gear-shield':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M12 3l7 3v5.5c0 4.4-3 8.1-7 9.5-4-1.4-7-5.1-7-9.5V6l7-3z" />
          <path d="M12 8v8" />
          <path d="M8.5 11.5L12 8l3.5 3.5" />
        </svg>
      );
    case 'troop-tank':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <rect x="3" y="13" width="18" height="6" rx="3" />
          <path d="M7 13v-3a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v3" />
          <path d="M15 9.5h6" />
          <circle cx="7" cy="16" r="1" fill="currentColor" />
          <circle cx="12" cy="16" r="1" fill="currentColor" />
          <circle cx="17" cy="16" r="1" fill="currentColor" />
        </svg>
      );
    case 'troop-air':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M12 3l2.2 6.5L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.5L12 3z" />
          <path d="M12 8v8" />
        </svg>
      );
    case 'troop-missile':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M15 4c3 0 5 2 5 5-2 3-5.5 6.5-9 8.5l-4.5-4.5C8.5 9.5 12 6 15 4z" />
          <path d="M6.5 13L4 15.5l4.5 4.5 2.5-2.5" />
          <circle cx="14.5" cy="9.5" r="1.2" fill="currentColor" />
        </svg>
      );
    case 'trophy':
    default:
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M7 4h10v5a5 5 0 0 1-10 0V4z" />
          <path d="M7 6H4v2a3 3 0 0 0 3 3" />
          <path d="M17 6h3v2a3 3 0 0 1-3 3" />
          <path d="M12 14v5" />
          <path d="M8 20h8" />
        </svg>
      );
  }
}

interface GoalIconBadgeProps {
  icon: GoalIcon;
  title: string;
  size?: BadgeSize;
  className?: string;
}

export function GoalIconBadge({
  icon,
  title,
  size = 'md',
  className = '',
}: GoalIconBadgeProps) {
  const imageSrc =
    icon.kind === 'url'
      ? icon.url
      : icon.kind === 'upload'
        ? icon.dataUrl
        : null;

  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [imageSrc]);

  const dimensions = SIZE_CLASSES[size];

  if (imageSrc && !imageFailed) {
    return (
      <span
        data-goal-icon-kind={icon.kind}
        className={`inline-flex shrink-0 overflow-hidden border border-[var(--border-accent)] bg-[var(--bg-surface-elevated)] shadow-xs ${dimensions.box} ${className}`}
      >
        <img
          src={imageSrc}
          alt={`${title} 图标`}
          onError={() => setImageFailed(true)}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  const presetId: GoalPresetIconId =
    icon.kind === 'preset' ? icon.presetId : 'hero-star';
  const def = getGoalPresetIconDefinition(presetId);

  return (
    <span
      data-goal-icon-kind={icon.kind === 'preset' ? 'preset' : 'fallback'}
      data-preset-id={def.id}
      className={`inline-flex shrink-0 items-center justify-center border ${def.borderClass} ${def.bgClass} ${def.accentClass} ${dimensions.box} ${className}`}
    >
      <GoalPresetIconSvg presetId={def.id} className={dimensions.icon} />
    </span>
  );
}
