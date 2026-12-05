import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Image as ImageIcon,
  Link2,
  Pencil,
  Plus,
  Server,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AVATAR_MAX_BYTES,
  AVATAR_MAX_DIMENSION,
  PRESET_AVATARS,
  type CompressedAvatarResult,
  createDefaultAvatar,
  formatServerLabel,
  isValidAvatarUrl,
  parseServerId,
} from '../domain/avatar';
import { calculateDailyProgress } from '../domain/store';
import type {
  PresetAvatarId,
  Profile,
  ProfileAvatar,
  ProfileDraft,
} from '../domain/types';
import type { AvatarCompressorFn } from '../env/types';
import { PresetAvatarGlyph, ProfileAvatarBadge } from './ProfileAvatarBadge';

export type ProfileModalMode = 'list' | 'create' | 'edit';

interface ProfileModalProps {
  open: boolean;
  initialMode: ProfileModalMode;
  initialEditProfileId?: string | null;
  profiles: Profile[];
  activeProfileId: string;
  currentGameDay: string;
  cycleAnchorWeekStart: string;
  compressAvatar: AvatarCompressorFn;
  onSwitchProfile: (profileId: string) => void;
  onCreateProfile: (draft: ProfileDraft) => void;
  onUpdateProfile: (profileId: string, draft: ProfileDraft) => void;
  onDeleteProfile: (profileId: string) => void;
  onClose: () => void;
}

type AvatarTab = 'preset' | 'url' | 'upload';

function formatKilobytes(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function ProfileModal({
  open,
  initialMode,
  initialEditProfileId = null,
  profiles,
  activeProfileId,
  currentGameDay,
  cycleAnchorWeekStart,
  compressAvatar,
  onSwitchProfile,
  onCreateProfile,
  onUpdateProfile,
  onDeleteProfile,
  onClose,
}: ProfileModalProps) {
  const [mode, setMode] = useState<ProfileModalMode>(initialMode);
  const [editingProfileId, setEditingProfileId] = useState<string | null>(
    initialEditProfileId,
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [serverInput, setServerInput] = useState('');
  const [avatarTab, setAvatarTab] = useState<AvatarTab>('preset');
  const [presetId, setPresetId] = useState<PresetAvatarId>('commander');
  const [urlInput, setUrlInput] = useState('');
  const [uploadedDataUrl, setUploadedDataUrl] = useState('');
  const [uploadMeta, setUploadMeta] = useState<CompressedAvatarResult | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const populateFormFromProfile = (profile: Profile) => {
    setName(profile.name);
    setServerInput(
      profile.homeServerId !== undefined ? String(profile.homeServerId) : '',
    );
    setUploadError(null);
    setFormError(null);
    setUploadMeta(null);

    if (profile.avatar.kind === 'preset') {
      setAvatarTab('preset');
      setPresetId(profile.avatar.presetId);
      setUrlInput('');
      setUploadedDataUrl('');
    } else if (profile.avatar.kind === 'url') {
      setAvatarTab('url');
      setUrlInput(profile.avatar.url);
      setPresetId('commander');
      setUploadedDataUrl('');
    } else {
      setAvatarTab('upload');
      setUploadedDataUrl(profile.avatar.dataUrl);
      setPresetId('commander');
      setUrlInput('');
    }
  };

  const resetCreateForm = () => {
    setName('');
    setServerInput('');
    setAvatarTab('preset');
    setPresetId('commander');
    setUrlInput('');
    setUploadedDataUrl('');
    setUploadMeta(null);
    setUploadError(null);
    setFormError(null);
  };

  useEffect(() => {
    if (!open) {
      return;
    }
    setConfirmDeleteId(null);
    setMode(initialMode);
    if (initialMode === 'create') {
      setEditingProfileId(null);
      resetCreateForm();
    } else if (initialMode === 'edit' && initialEditProfileId) {
      const target = profiles.find((p) => p.id === initialEditProfileId);
      if (target) {
        setEditingProfileId(target.id);
        populateFormFromProfile(target);
      } else {
        setMode('list');
        setEditingProfileId(null);
      }
    } else {
      setEditingProfileId(null);
    }
    // Intentionally sync only when modal opens or requested mode/target changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialMode, initialEditProfileId]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const previewAvatar: ProfileAvatar = useMemo(() => {
    if (avatarTab === 'url' && isValidAvatarUrl(urlInput)) {
      return { kind: 'url', url: urlInput.trim() };
    }
    if (avatarTab === 'upload' && uploadedDataUrl) {
      return { kind: 'upload', dataUrl: uploadedDataUrl };
    }
    return createDefaultAvatar(presetId);
  }, [avatarTab, presetId, urlInput, uploadedDataUrl]);

  if (!open) {
    return null;
  }

  const confirmDeleteProfile =
    confirmDeleteId !== null
      ? profiles.find((profile) => profile.id === confirmDeleteId) ?? null
      : null;

  const canDeleteProfiles = profiles.length > 1;

  const openCreateForm = () => {
    setConfirmDeleteId(null);
    setEditingProfileId(null);
    resetCreateForm();
    setMode('create');
  };

  const openEditForm = (profile: Profile) => {
    setConfirmDeleteId(null);
    setEditingProfileId(profile.id);
    populateFormFromProfile(profile);
    setMode('edit');
  };

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    setUploading(true);
    setUploadError(null);
    setFormError(null);
    try {
      const result = await compressAvatar(file, {
        maxDimension: AVATAR_MAX_DIMENSION,
        maxBytes: AVATAR_MAX_BYTES,
      });
      setUploadedDataUrl(result.dataUrl);
      setUploadMeta(result);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : '图片压缩失败，请更换其他图片重试。',
      );
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  };

  const handleSubmitForm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('请输入角色档案名称。');
      return;
    }

    let homeServerId: number | undefined;
    if (serverInput.trim() !== '') {
      const parsed = parseServerId(serverInput);
      if (parsed === undefined) {
        setFormError('服务器编号必须为 1 ~ 99999 之间的正整数（例如 105）。');
        return;
      }
      homeServerId = parsed;
    }

    let avatar: ProfileAvatar;
    if (avatarTab === 'preset') {
      avatar = { kind: 'preset', presetId };
    } else if (avatarTab === 'url') {
      if (!isValidAvatarUrl(urlInput)) {
        setFormError('请输入有效的 http:// 或 https:// 图片链接。');
        return;
      }
      avatar = { kind: 'url', url: urlInput.trim() };
    } else {
      if (!uploadedDataUrl) {
        setFormError('请先上传一张本地图片作为头像。');
        return;
      }
      avatar = { kind: 'upload', dataUrl: uploadedDataUrl };
    }

    const draft: ProfileDraft = {
      name: trimmedName,
      homeServerId,
      avatar,
    };

    if (mode === 'create') {
      onCreateProfile(draft);
      onClose();
    } else if (mode === 'edit' && editingProfileId) {
      onUpdateProfile(editingProfileId, draft);
      setMode('list');
      setEditingProfileId(null);
    }
  };

  const parsedServerPreview =
    serverInput.trim() !== '' ? parseServerId(serverInput) : undefined;

  const modalTitle =
    mode === 'create'
      ? '新建角色档案'
      : mode === 'edit'
        ? '编辑角色档案'
        : '管理角色档案';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={onClose}
    >
      <div
        className="tactical-card flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border-b-0 shadow-2xl sm:max-h-[90vh] sm:rounded-2xl sm:border-b"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[var(--border-subtle)] sm:hidden" />

        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            {mode !== 'list' && (
              <button
                type="button"
                onClick={() => {
                  setMode('list');
                  setEditingProfileId(null);
                  setFormError(null);
                }}
                aria-label="返回角色档案列表"
                className="shrink-0 rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <div className="min-w-0">
              <h2
                id="profile-modal-title"
                className="truncate text-base font-bold text-[var(--text-primary)]"
              >
                {modalTitle}
              </h2>
              <p className="truncate text-xs text-[var(--text-muted)]">
                免登录多角色管理 · 每个角色档案的任务、打卡与偏好完全隔离
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭角色档案管理"
            className="shrink-0 rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-4">
          {mode === 'list' ? (
            <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                共 {profiles.length} 个角色档案
              </span>
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-cyan)] px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:brightness-110"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>新建角色档案</span>
              </button>
            </div>

            {confirmDeleteProfile && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--accent-rose)]/45 bg-[var(--accent-rose-soft)] p-3.5"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-rose)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      确认删除角色档案「{confirmDeleteProfile.name}」？
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      该角色档案下的 {confirmDeleteProfile.tasks.length} 项任务、今日打卡记录及界面偏好将被永久清除，无法恢复。
                    </p>
                    <div className="mt-3 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                      >
                        取消删除
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteProfile(confirmDeleteProfile.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-lg bg-[var(--accent-rose)] px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
                      >
                        确认删除
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <ul className="space-y-2.5">
              {profiles.map((profile) => {
                const isActive = profile.id === activeProfileId;
                const progress = calculateDailyProgress(profile, {
                  gameDay: currentGameDay,
                  cycleAnchorWeekStart,
                });

                return (
                  <li
                    key={profile.id}
                    className={`tactical-card-elevated flex flex-wrap items-center justify-between gap-3 rounded-xl p-3 transition ${
                      isActive
                        ? 'border-[var(--accent-cyan)]/60 ring-1 ring-[var(--accent-cyan)]/25'
                        : ''
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <ProfileAvatarBadge
                        avatar={profile.avatar}
                        name={profile.name}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                            {profile.name}
                          </span>
                          {profile.homeServerId !== undefined && (
                            <span className="inline-flex items-center gap-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-cyan)]">
                              <Server className="h-2.5 w-2.5" aria-hidden="true" />
                              {formatServerLabel(profile.homeServerId)}
                            </span>
                          )}
                          {isActive && (
                            <span className="rounded-md bg-[var(--accent-cyan-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-cyan)]">
                              当前使用
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                          今日进度 {progress.completed} / {progress.total}（{progress.percentage}%）
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => {
                            onSwitchProfile(profile.id);
                            onClose();
                          }}
                          aria-label={`从列表切换到 ${profile.name}`}
                          className="rounded-lg border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-cyan)] transition hover:brightness-110"
                        >
                          切换
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditForm(profile)}
                        aria-label={`编辑角色档案 ${profile.name}`}
                        title="编辑角色档案"
                        className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--accent-cyan)]"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={!canDeleteProfiles}
                        onClick={() => setConfirmDeleteId(profile.id)}
                        aria-label={`删除角色档案 ${profile.name}`}
                        title={
                          canDeleteProfiles
                            ? '删除角色档案'
                            : '至少保留 1 个角色档案，请先新建其他角色'
                        }
                        className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--accent-rose-soft)] hover:text-[var(--accent-rose)] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            {!canDeleteProfiles && (
              <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs text-[var(--text-muted)]">
                提示：系统至少需要保留 1 个角色档案。如需删除当前角色，请先点击上方「新建角色档案」创建一个新角色档案。
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmitForm} noValidate className="mt-4 space-y-4">
            <div className="tactical-card-elevated flex items-center gap-3.5 rounded-xl p-3.5">
              <ProfileAvatarBadge
                avatar={previewAvatar}
                name={name.trim() || '新角色'}
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-[var(--text-primary)]">
                  {name.trim() || '未命名指挥官'}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  {parsedServerPreview !== undefined ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-cyan-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-cyan)]">
                      <Server className="h-3 w-3" aria-hidden="true" />
                      {formatServerLabel(parsedServerPreview)}
                    </span>
                  ) : (
                    <span>尚未绑定所在服务器（可选）</span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-name-input"
                  className="mb-1 block text-xs font-semibold text-[var(--text-primary)]"
                >
                  角色档案名称
                </label>
                <input
                  id="profile-name-input"
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="例如：主号指挥官 / 农田小号"
                  maxLength={32}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-server-input"
                  className="mb-1 block text-xs font-semibold text-[var(--text-primary)]"
                >
                  所在服务器编号（可选）
                </label>
                <div className="flex items-center overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] focus-within:border-[var(--accent-cyan)]">
                  <span className="select-none border-r border-[var(--border-subtle)] px-2.5 py-2 font-mono text-xs font-semibold text-[var(--text-muted)]">
                    #
                  </span>
                  <input
                    id="profile-server-input"
                    type="text"
                    inputMode="numeric"
                    value={serverInput}
                    onChange={(event) => setServerInput(event.target.value)}
                    placeholder="如 105"
                    className="w-full bg-transparent px-3 py-2 font-mono text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div>
              <span className="mb-2 block text-xs font-semibold text-[var(--text-primary)]">
                头像来源
              </span>
              <div
                role="tablist"
                aria-label="头像来源切换"
                className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={avatarTab === 'preset'}
                  onClick={() => {
                    setAvatarTab('preset');
                    setFormError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    avatarTab === 'preset'
                      ? 'bg-[var(--accent-cyan)] font-semibold text-slate-950'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>预设图标</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={avatarTab === 'url'}
                  onClick={() => {
                    setAvatarTab('url');
                    setFormError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    avatarTab === 'url'
                      ? 'bg-[var(--accent-cyan)] font-semibold text-slate-950'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>图片 URL</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={avatarTab === 'upload'}
                  onClick={() => {
                    setAvatarTab('upload');
                    setFormError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    avatarTab === 'upload'
                      ? 'bg-[var(--accent-cyan)] font-semibold text-slate-950'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>本地上传</span>
                </button>
              </div>

              {avatarTab === 'preset' && (
                <div className="mt-3 grid grid-cols-4 gap-2">
                  {PRESET_AVATARS.map((preset) => {
                    const selected = presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setPresetId(preset.id)}
                        aria-label={preset.label}
                        aria-pressed={selected}
                        className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center transition ${
                          selected
                            ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] ring-1 ring-[var(--accent-cyan)]/40'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] hover:border-[var(--border-accent)]'
                        }`}
                      >
                        <span
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${preset.borderClass} ${preset.bgClass} ${preset.accentClass}`}
                        >
                          <PresetAvatarGlyph
                            presetId={preset.id}
                            className="h-4 w-4"
                          />
                        </span>
                        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                          {preset.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {avatarTab === 'url' && (
                <div className="mt-3 space-y-2">
                  <label
                    htmlFor="profile-avatar-url"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    头像图片 URL
                  </label>
                  <input
                    id="profile-avatar-url"
                    type="url"
                    value={urlInput}
                    onChange={(event) => setUrlInput(event.target.value)}
                    placeholder="https://example.com/commander-avatar.png"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
                  />
                  <p className="text-[11px] text-[var(--text-muted)]">
                    支持 http:// 或 https:// 外部图片链接；若加载失败将自动回退至默认战术徽章。
                  </p>
                </div>
              )}

              {avatarTab === 'upload' && (
                <div className="mt-3 space-y-2.5">
                  <label
                    htmlFor="profile-avatar-upload"
                    className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-accent)] bg-[var(--bg-surface-elevated)] px-4 py-4 text-center transition hover:bg-[var(--bg-surface-hover)]"
                  >
                    <ImageIcon
                      className="h-5 w-5 text-[var(--accent-cyan)]"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {uploading ? '正在前端压缩缩略图...' : '点击选择本地图片上传'}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      自动缩放至 {AVATAR_MAX_DIMENSION}×{AVATAR_MAX_DIMENSION} 以内并压缩至 {Math.round(AVATAR_MAX_BYTES / 1024)} KB 以下，保持本地存储与同步轻量
                    </span>
                  </label>
                  <input
                    id="profile-avatar-upload"
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    disabled={uploading}
                    className="sr-only"
                  />

                  {uploadMeta && (
                    <div className="flex items-center justify-between rounded-lg border border-[var(--accent-emerald)]/35 bg-[var(--accent-emerald-soft)] px-3 py-2 text-xs text-[var(--accent-emerald)]">
                      <span>
                        已压缩为 {uploadMeta.width}×{uploadMeta.height} 缩略图
                      </span>
                      <span className="font-mono font-semibold">
                        {formatKilobytes(uploadMeta.byteSize)}
                      </span>
                    </div>
                  )}

                  {uploadError && (
                    <p
                      role="alert"
                      className="rounded-lg border border-[var(--accent-rose)]/40 bg-[var(--accent-rose-soft)] px-3 py-2 text-xs text-[var(--accent-rose)]"
                    >
                      {uploadError}
                    </p>
                  )}
                </div>
              )}
            </div>

            {formError && (
              <p
                role="alert"
                className="rounded-xl border border-[var(--accent-rose)]/40 bg-[var(--accent-rose-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-rose)]"
              >
                {formError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
              <button
                type="button"
                onClick={() => {
                  if (initialMode === 'create' && mode === 'create') {
                    onClose();
                  } else {
                    setMode('list');
                    setEditingProfileId(null);
                    setFormError(null);
                  }
                }}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-cyan)] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:brightness-110 disabled:opacity-45"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{mode === 'create' ? '创建并切换' : '保存角色档案'}</span>
              </button>
            </div>
          </form>
        )}
        </div>
      </div>
    </div>
  );
}
