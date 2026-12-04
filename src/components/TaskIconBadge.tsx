import {
  Calendar,
  Clock,
  Coins,
  Crosshair,
  Flag,
  Flame,
  Gift,
  Package,
  Shield,
  Star,
  Swords,
  Target,
  Trophy,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { getTacticalBadgeDefinition } from '../domain/taskAssets';
import type {
  TacticalBadgeId,
  TaskIcon,
  TaskLucideIconId,
} from '../domain/types';

type BadgeSize = 'xs' | 'sm' | 'md' | 'lg';

const SIZE_CLASSES: Record<BadgeSize, { box: string; icon: string }> = {
  xs: { box: 'h-6 w-6 rounded-md', icon: 'h-3.5 w-3.5' },
  sm: { box: 'h-8 w-8 rounded-lg', icon: 'h-4 w-4' },
  md: { box: 'h-9 w-9 rounded-xl', icon: 'h-5 w-5' },
  lg: { box: 'h-12 w-12 rounded-2xl', icon: 'h-6 w-6' },
};

export function TacticalBadgeSvg({
  badgeId,
  className,
}: {
  badgeId: TacticalBadgeId;
  className: string;
}) {
  switch (badgeId) {
    case 'secret-task':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M5 4h11l3 3v13H5z" />
          <path d="M16 4v3h3" />
          <path d="M12 10.5l1.1 2.2 2.4.3-1.8 1.7.4 2.4-2.1-1.1-2.1 1.1.4-2.4-1.8-1.7 2.4-.3z" />
        </svg>
      );
    case 'truck':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M2 7h12v9H2z" />
          <path d="M14 10h4l3 3v3h-7z" />
          <path d="M5 10h6" />
          <circle cx="6.5" cy="17.5" r="2" />
          <circle cx="17.5" cy="17.5" r="2" />
        </svg>
      );
    case 'radar':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="5" opacity="0.65" />
          <path d="M12 12L18.5 5.5" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" />
          <circle cx="15.5" cy="14.5" r="1" fill="currentColor" />
        </svg>
      );
    case 'crystal-boss':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M12 2L19 9L12 22L5 9L12 2Z" />
          <path d="M5 9H19" />
          <path d="M12 2L9 9L12 22L15 9L12 2Z" opacity="0.7" />
        </svg>
      );
    case 'code-boss':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <polygon points="12 2 20 6.5 20 17.5 12 22 4 17.5 4 6.5 12 2" />
          <circle cx="12" cy="12" r="3" />
          <path d="M12 5v4" />
          <path d="M12 15v4" />
          <path d="M6.5 8.8l3 1.7" />
          <path d="M14.5 13.5l3 1.7" />
        </svg>
      );
    case 'doom-walker':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M6 10a6 6 0 1 1 12 0c0 2.6-1.2 4.3-2.5 5.3V18h-7v-2.7C7.2 14.3 6 12.6 6 10z" />
          <circle cx="9.5" cy="10.5" r="1.2" fill="currentColor" />
          <circle cx="14.5" cy="10.5" r="1.2" fill="currentColor" />
          <path d="M10 18v3" />
          <path d="M14 18v3" />
          <path d="M9 14.5h6" />
        </svg>
      );
    case 'store':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M3 9l2-5h14l2 5" />
          <path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
          <path d="M5 12v8h14v-8" />
          <path d="M10 20v-5h4v5" />
        </svg>
      );
    case 'arena':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" />
          <path d="M9 9l6 6" />
          <path d="M15 9l-6 6" />
        </svg>
      );
    case 'vs-duel':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M4 5l4 14 4-14" />
          <path d="M19.5 7.5c-1-1.3-3.5-1.3-4.3 0-.8 1.2.4 2.2 2 2.8 1.8.6 2.9 1.6 2.2 3.2-.7 1.6-3.3 1.9-4.9.5" />
        </svg>
      );
    case 'arms-race':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="7.5" />
          <path d="M12 7v5l3.5 2" />
          <path d="M12 2v2.5" />
          <path d="M12 19.5V22" />
          <path d="M2 12h2.5" />
          <path d="M19.5 12H22" />
        </svg>
      );
    case 'shiny-star':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M12 2l2.6 6.4L21 11l-6.4 2.6L12 20l-2.6-6.4L3 11l6.4-2.6L12 2z" />
          <path d="M18.5 3.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z" />
        </svg>
      );
    case 'stamina':
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="6" y="4" width="12" height="17" rx="2.5" />
          <path d="M9.5 2h5" />
          <path d="M13 8l-3.5 5h3L11 17l4-5.5h-3L13 8z" />
        </svg>
      );
  }
}

export function TaskLucideGlyph({
  iconId,
  className,
}: {
  iconId: TaskLucideIconId;
  className: string;
}) {
  switch (iconId) {
    case 'swords':
      return <Swords className={className} aria-hidden="true" />;
    case 'flame':
      return <Flame className={className} aria-hidden="true" />;
    case 'crosshair':
      return <Crosshair className={className} aria-hidden="true" />;
    case 'trophy':
      return <Trophy className={className} aria-hidden="true" />;
    case 'gift':
      return <Gift className={className} aria-hidden="true" />;
    case 'zap':
      return <Zap className={className} aria-hidden="true" />;
    case 'clock':
      return <Clock className={className} aria-hidden="true" />;
    case 'calendar':
      return <Calendar className={className} aria-hidden="true" />;
    case 'star':
      return <Star className={className} aria-hidden="true" />;
    case 'target':
      return <Target className={className} aria-hidden="true" />;
    case 'flag':
      return <Flag className={className} aria-hidden="true" />;
    case 'coins':
      return <Coins className={className} aria-hidden="true" />;
    case 'package':
      return <Package className={className} aria-hidden="true" />;
    case 'users':
      return <Users className={className} aria-hidden="true" />;
    case 'wrench':
      return <Wrench className={className} aria-hidden="true" />;
    case 'shield':
    default:
      return <Shield className={className} aria-hidden="true" />;
  }
}

interface TaskIconBadgeProps {
  icon: TaskIcon;
  title: string;
  size?: BadgeSize;
  className?: string;
}

export function TaskIconBadge({
  icon,
  title,
  size = 'sm',
  className = '',
}: TaskIconBadgeProps) {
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
        data-task-icon-kind={icon.kind}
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

  if (icon.kind === 'lucide') {
    return (
      <span
        data-task-icon-kind="lucide"
        data-lucide-id={icon.iconId}
        className={`inline-flex shrink-0 items-center justify-center border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)] ${dimensions.box} ${className}`}
      >
        <TaskLucideGlyph iconId={icon.iconId} className={dimensions.icon} />
      </span>
    );
  }

  const badgeId: TacticalBadgeId =
    icon.kind === 'tactical' ? icon.badgeId : 'secret-task';
  const def = getTacticalBadgeDefinition(badgeId);

  return (
    <span
      data-task-icon-kind={icon.kind === 'tactical' ? 'tactical' : 'fallback'}
      data-badge-id={def.id}
      className={`inline-flex shrink-0 items-center justify-center border ${def.borderClass} ${def.bgClass} ${def.accentClass} ${dimensions.box} ${className}`}
    >
      <TacticalBadgeSvg badgeId={def.id} className={dimensions.icon} />
    </span>
  );
}
