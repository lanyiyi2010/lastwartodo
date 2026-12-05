import {
  ArrowLeftRight,
  BarChart3,
  Check,
  ChevronDown,
  Clock,
  Flag,
  Moon,
  Plus,
  Radar,
  Server,
  Settings,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Timer,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatServerLabel } from '../domain/avatar';
import type { GameDaySnapshot } from '../domain/schedule';
import type { SyncStatus } from '../domain/sync';
import type { Profile, ThemeMode } from '../domain/types';
import { ProfileAvatarBadge } from './ProfileAvatarBadge';
import type { MobileClockMode } from './mobileClock';
import { getSyncStatusMeta } from './syncUi';

export type TopModalKind = 'history' | 'server' | 'goals' | 'addTask';

export interface HeaderTopBadges {
  historyStreak: number;
  historyAverage: number | null;
  shinyTodayCount: number;
  homeShinyToday: boolean;
  activeGoalsCount: number;
}

interface HeaderProps {
  profiles: Profile[];
  activeProfile: Profile;
  snapshot: GameDaySnapshot;
  theme: ThemeMode;
  syncStatus: SyncStatus;
  activeTopModal: TopModalKind | null;
  topBadges: HeaderTopBadges;
  mobileClockMode: MobileClockMode;
  onCycleMobileClockMode: () => void;
  onOpenTopModal: (modal: TopModalKind) => void;
  onSwitchProfile: (profileId: string) => void;
  onOpenCreateProfile: () => void;
  onOpenManageProfiles: () => void;
  onOpenSyncBackup: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
}

export function Header({
  profiles,
  activeProfile,
  snapshot,
  theme,
  syncStatus,
  activeTopModal,
  topBadges,
  mobileClockMode,
  onCycleMobileClockMode,
  onOpenTopModal,
  onSwitchProfile,
  onOpenCreateProfile,
  onOpenManageProfiles,
  onOpenSyncBackup,
  onToggleTheme,
  onOpenSettings,
}: HeaderProps) {
  const { resetOffsetMinutes } = snapshot;
  const syncIndicator = getSyncStatusMeta(syncStatus);
  const SyncIcon = syncIndicator.Icon;

  const mobileClockMeta =
    mobileClockMode === 'countdown'
      ? {
          shortLabel: '重置',
          fullLabel: '重置倒计时',
          value: snapshot.countdownFormatted,
          Icon: Timer,
          buttonClass:
            'border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]',
          valueClass: 'text-[var(--accent-amber)]',
        }
      : mobileClockMode === 'server'
        ? {
            shortLabel: '服时',
            fullLabel: '服务器时间',
            value: snapshot.serverTimeFormatted,
            Icon: Clock,
            buttonClass:
              'border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]',
            valueClass: 'text-[var(--text-primary)]',
          }
        : {
            shortLabel: '本地',
            fullLabel: '本地时间',
            value: snapshot.localTimeFormatted,
            Icon: Clock,
            buttonClass:
              'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]',
            valueClass: 'text-[var(--text-primary)]',
          };
  const MobileClockIcon = mobileClockMeta.Icon;

  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!profileMenuOpen) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (
        profileMenuContainerRef.current &&
        !profileMenuContainerRef.current.contains(event.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md sm:border-b-0 sm:bg-[var(--bg-surface)]/90">
        <div className="mx-auto max-w-5xl px-3.5 py-2 sm:flex sm:h-16 sm:items-center sm:px-6 sm:py-0">
          <div className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 sm:flex sm:flex-nowrap sm:items-center sm:justify-between sm:gap-3">
            {/* Row 1 Left: Brand */}
            <div className="order-1 flex min-w-0 items-center gap-2 sm:gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)] shadow-sm sm:h-10 sm:w-10">
                <Shield className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-sm font-bold tracking-tight text-[var(--text-primary)] sm:text-lg">
                  Last War Todo
                </h1>
                <p className="hidden text-xs text-[var(--text-muted)] sm:block">
                  游戏日 {snapshot.gameDay}
                  {resetOffsetMinutes !== 0
                    ? ` · 偏移 ${resetOffsetMinutes > 0 ? '+' : ''}${resetOffsetMinutes}m`
                    : ''}
                </p>
              </div>
            </div>

            {/* Row 1 Right on Mobile / Far Right on Desktop: 3 Frameless Icon-Only Utility Buttons */}
            <div className="order-2 flex shrink-0 items-center justify-self-end gap-0.5 sm:order-3 sm:gap-1">
              <button
                type="button"
                onClick={onOpenSyncBackup}
                aria-label={`云同步状态：${syncIndicator.label}`}
                title={`云端同步与备份（${syncIndicator.label}）`}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-xl transition ${syncIndicator.iconClassName}`}
              >
                <SyncIcon
                  className={`h-5 w-5 ${syncIndicator.spin ? 'animate-spin' : ''}`}
                  strokeWidth={2.25}
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? '切换浅色模式' : '切换暗黑战术模式'}
                title={theme === 'dark' ? '切换浅色模式' : '切换暗黑战术模式'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl transition hover:bg-[var(--bg-surface-hover)]"
              >
                {theme === 'dark' ? (
                  <Sun
                    className="h-5 w-5 text-[var(--accent-amber)]"
                    strokeWidth={2.25}
                    aria-hidden="true"
                  />
                ) : (
                  <Moon
                    className="h-5 w-5 text-[var(--accent-cyan)]"
                    strokeWidth={2.25}
                    aria-hidden="true"
                  />
                )}
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="打开设置"
                title="打开设置"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <Settings className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
              </button>
            </div>

            {/* Row 2 Left on Mobile / Right-aligned before icons on Desktop: Active Profile Dropdown Switcher */}
            <div
              ref={profileMenuContainerRef}
              className="relative order-3 min-w-0 max-w-full justify-self-start sm:order-2 sm:ml-auto"
            >
              <button
                type="button"
                data-testid="active-profile-capsule"
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                aria-label={`当前角色档案：${activeProfile.name}${activeProfile.homeServerId !== undefined ? ` ${formatServerLabel(activeProfile.homeServerId)}` : ''}`}
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan-soft)] px-2 py-1 text-xs font-bold text-[var(--text-primary)] shadow-xs transition hover:border-[var(--accent-cyan)] hover:brightness-105 sm:h-9 sm:max-w-[14rem] sm:gap-2 sm:px-2.5 md:max-w-[16rem]"
              >
                <ProfileAvatarBadge
                  avatar={activeProfile.avatar}
                  name={activeProfile.name}
                  size="xs"
                />
                <span className="max-w-[6.5rem] truncate sm:max-w-[7.5rem]">
                  {activeProfile.name}
                </span>
                {activeProfile.homeServerId !== undefined && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--bg-surface)]/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-cyan)]">
                    <Server className="h-2.5 w-2.5" aria-hidden="true" />
                    {formatServerLabel(activeProfile.homeServerId)}
                  </span>
                )}
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)] transition-transform ${
                    profileMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  aria-label="切换角色档案"
                  className="tactical-card absolute left-0 z-40 mt-2 w-64 max-w-[calc(100vw-1.75rem)] rounded-2xl p-2 shadow-2xl sm:left-auto sm:right-0"
                >
                  <div className="max-h-64 space-y-1 overflow-y-auto">
                    {profiles.map((profile) => {
                      const isActive = profile.id === activeProfile.id;
                      return (
                        <button
                          key={profile.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isActive}
                          aria-label={
                            isActive
                              ? `当前角色档案：${profile.name}${profile.homeServerId !== undefined ? ` ${formatServerLabel(profile.homeServerId)}` : ''}`
                              : `切换到角色档案 ${profile.name}`
                          }
                          onClick={() => {
                            if (!isActive) {
                              onSwitchProfile(profile.id);
                            }
                            setProfileMenuOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                            isActive
                              ? 'bg-[var(--accent-cyan-soft)] font-bold text-[var(--text-primary)]'
                              : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="flex min-w-0 flex-1 items-center gap-2">
                            <ProfileAvatarBadge
                              avatar={profile.avatar}
                              name={profile.name}
                              size="xs"
                            />
                            <span className="truncate">{profile.name}</span>
                            {profile.homeServerId !== undefined && (
                              <span
                                className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                  isActive
                                    ? 'bg-[var(--bg-surface)]/80 text-[var(--accent-cyan)]'
                                    : 'bg-[var(--bg-surface-elevated)] text-[var(--text-muted)]'
                                }`}
                              >
                                <Server className="h-2.5 w-2.5" aria-hidden="true" />
                                {formatServerLabel(profile.homeServerId)}
                              </span>
                            )}
                          </span>
                          {isActive && (
                            <Check
                              className="h-3.5 w-3.5 shrink-0 text-[var(--accent-emerald)]"
                              strokeWidth={2.5}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-2 flex items-center justify-end gap-1.5 border-t border-[var(--border-subtle)] pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onOpenCreateProfile();
                      }}
                      aria-label="新建角色档案"
                      title="新建角色档案"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--accent-cyan)] transition hover:bg-[var(--accent-cyan-soft)]"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onOpenManageProfiles();
                      }}
                      aria-label="管理角色档案"
                      title="管理与编辑角色档案"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <SlidersHorizontal
                        className="h-4 w-4"
                        strokeWidth={2.25}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Row 2 Right on Mobile ONLY: Single Tappable Clock Switcher */}
            <button
              type="button"
              data-testid="mobile-clock-switcher"
              onClick={onCycleMobileClockMode}
              aria-label={`切换顶部时间显示（当前：${mobileClockMeta.fullLabel} ${mobileClockMeta.value}）`}
              title="点击切换重置倒计时 / 服务器时间 / 本地时间"
              className={`order-4 inline-flex h-8 shrink-0 items-center gap-1.5 justify-self-end rounded-full border px-2.5 text-xs font-semibold transition active:scale-[0.98] sm:hidden ${mobileClockMeta.buttonClass}`}
            >
              <MobileClockIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold">{mobileClockMeta.shortLabel}</span>
              <span
                className={`font-mono text-xs font-bold tabular-nums ${mobileClockMeta.valueClass}`}
              >
                {mobileClockMeta.value}
              </span>
              <ArrowLeftRight
                className="h-3 w-3 shrink-0 opacity-60"
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile: scrolls naturally with page; Desktop: sticks flush under header row 1 */}
      <div className="relative z-20 sm:sticky sm:top-[calc(4rem+env(safe-area-inset-top))] sm:border-b sm:border-[var(--border-subtle)] sm:bg-[var(--bg-surface)]/90 sm:backdrop-blur-md">
        <div className="mx-auto max-w-5xl px-3.5 pt-3 sm:px-6 sm:pb-3 sm:pt-0">
          {/* Top 4 Quick Action Buttons (Modal Triggers) */}
          <div
            role="toolbar"
            aria-label="顶部功能快捷栏"
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
          >
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={activeTopModal === 'history'}
              onClick={() => onOpenTopModal('history')}
              className={`inline-flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                activeTopModal === 'history'
                  ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)] shadow-xs'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] hover:border-[var(--border-accent)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <BarChart3 className="h-4 w-4 shrink-0 text-[var(--accent-cyan)]" aria-hidden="true" />
                <span className="truncate">近7天完成率</span>
              </span>
              {topBadges.historyAverage !== null ? (
                <span className="shrink-0 rounded-full bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--text-secondary)]">
                  均 {topBadges.historyAverage}%
                </span>
              ) : topBadges.historyStreak > 0 ? (
                <span className="shrink-0 rounded-full bg-[var(--accent-amber-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-amber)]">
                  {topBadges.historyStreak}天
                </span>
              ) : null}
            </button>

            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={activeTopModal === 'server'}
              onClick={() => onOpenTopModal('server')}
              className={`inline-flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                activeTopModal === 'server'
                  ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)] shadow-xs'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] hover:border-[var(--border-accent)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <Radar className="h-4 w-4 shrink-0 text-[var(--accent-amber)]" aria-hidden="true" />
                <span className="truncate">服务器情报</span>
              </span>
              {topBadges.shinyTodayCount > 0 ? (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--accent-emerald-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-emerald)]">
                  <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                  {topBadges.shinyTodayCount}服
                </span>
              ) : topBadges.homeShinyToday ? (
                <span className="shrink-0 rounded-full bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-amber)]">
                  本服闪亮
                </span>
              ) : null}
            </button>

            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={activeTopModal === 'goals'}
              onClick={() => onOpenTopModal('goals')}
              className={`inline-flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                activeTopModal === 'goals'
                  ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)] shadow-xs'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] hover:border-[var(--border-accent)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <Flag className="h-4 w-4 shrink-0 text-[var(--accent-amber)]" aria-hidden="true" />
                <span className="truncate">长期目标</span>
              </span>
              {topBadges.activeGoalsCount > 0 && (
                <span className="shrink-0 rounded-full bg-[var(--accent-amber-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-amber)]">
                  {topBadges.activeGoalsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={activeTopModal === 'addTask'}
              onClick={() => onOpenTopModal('addTask')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-cyan)] px-3 py-2 text-xs font-bold text-slate-950 shadow-xs transition hover:brightness-110"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>新增任务</span>
            </button>
          </div>

          {/* Compact Single-Row Time Cards (Desktop >= sm; Mobile uses Row 2 single switcher) */}
          <div className="hidden sm:mt-3 sm:grid sm:grid-cols-3 sm:gap-2.5">
            <div
              aria-label="服务器时间"
              className="tactical-card-elevated flex items-center justify-between rounded-xl px-3.5 py-2.5"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[var(--accent-cyan)]">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>服务器时间 (UTC-2)</span>
              </div>
              <div className="font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
                {snapshot.serverTimeFormatted}
              </div>
            </div>

            <div
              aria-label="本地时间"
              className="tactical-card-elevated flex items-center justify-between rounded-xl px-3.5 py-2.5"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[var(--text-secondary)]">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>本地时间 ({snapshot.localTimeZoneLabel})</span>
              </div>
              <div className="font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
                {snapshot.localTimeFormatted}
              </div>
            </div>

            <div
              aria-label="重置倒计时"
              className="flex items-center justify-between rounded-xl border border-[var(--accent-amber)]/30 bg-[var(--accent-amber-soft)] px-3.5 py-2.5"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[var(--accent-amber)]">
                <Timer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>距下次游戏日重置</span>
              </div>
              <div className="font-mono text-lg font-bold tabular-nums text-[var(--accent-amber)]">
                {snapshot.countdownFormatted}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
