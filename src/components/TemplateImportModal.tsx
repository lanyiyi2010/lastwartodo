import {
  BookmarkPlus,
  Check,
  Database,
  Flame,
  Layers,
  Repeat,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  BUILTIN_LAST_WAR_PRESETS,
  BUILTIN_PRESET_GROUPS,
  type PresetGroupId,
  getPresetsByGroup,
} from '../domain/presets';
import {
  evaluateLimitedDeadline,
  formatRecurrenceSummary,
} from '../domain/schedule';
import { getTaskCategoryDefinition } from '../domain/taskAssets';
import type {
  CustomTemplate,
  CustomTemplateDraft,
  Profile,
  TaskPoolItem,
} from '../domain/types';
import {
  SubtaskBundleSummary,
  SubtaskCountBadge,
  matchesSubtaskKeyword,
} from './SubtaskBundleSummary';
import { TaskIconBadge } from './TaskIconBadge';

export type TemplateImportTab = 'presets' | 'custom' | 'pool';

interface TemplateImportModalProps {
  open: boolean;
  initialTab: TemplateImportTab;
  activeProfile: Profile;
  customTemplates: CustomTemplate[];
  taskPool: TaskPoolItem[];
  now: Date;
  localTimeZone?: string;
  onImportPresets: (presetIds: string[]) => void;
  onSaveCustomTemplate: (draft: CustomTemplateDraft) => void;
  onImportCustomTemplate: (templateId: string, selectedIndices: number[]) => void;
  onDeleteCustomTemplate: (templateId: string) => void;
  onImportFromTaskPool: (poolItemIds: string[]) => void;
  onOpenTaskPoolManager: () => void;
  onClose: () => void;
}

const ALL_PRESET_IDS = BUILTIN_LAST_WAR_PRESETS.map((item) => item.id);

export function TemplateImportModal({
  open,
  initialTab,
  activeProfile,
  customTemplates,
  taskPool,
  now,
  localTimeZone,
  onImportPresets,
  onSaveCustomTemplate,
  onImportCustomTemplate,
  onDeleteCustomTemplate,
  onImportFromTaskPool,
  onOpenTaskPoolManager,
  onClose,
}: TemplateImportModalProps) {
  const [activeTab, setActiveTab] = useState<TemplateImportTab>(initialTab);

  // Built-in presets selection state
  const [selectedPresetIds, setSelectedPresetIds] = useState<string[]>(ALL_PRESET_IDS);

  // Custom templates state
  const [templateName, setTemplateName] = useState('');
  const [templateDesc, setTemplateDesc] = useState('');
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [customSelections, setCustomSelections] = useState<Record<string, number[]>>({});

  // Task Pool import state
  const [poolSearch, setPoolSearch] = useState('');
  const [poolKindFilter, setPoolKindFilter] = useState<'all' | 'recurring' | 'limited'>('all');
  const [selectedPoolIds, setSelectedPoolIds] = useState<string[]>([]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setActiveTab(initialTab);
    setSelectedPresetIds(ALL_PRESET_IDS);
    setTemplateName('');
    setTemplateDesc('');
    setTemplateError(null);
    setPoolSearch('');
    setPoolKindFilter('all');
    setSelectedPoolIds([]);
  }, [open, initialTab]);

  // Keep per-template default selections initialized when templates list changes
  useEffect(() => {
    setCustomSelections((prev) => {
      const next: Record<string, number[]> = {};
      for (const tpl of customTemplates) {
        if (prev[tpl.id]) {
          next[tpl.id] = prev[tpl.id].filter((idx) => idx >= 0 && idx < tpl.tasks.length);
        } else {
          next[tpl.id] = tpl.tasks.map((_, idx) => idx);
        }
      }
      return next;
    });
  }, [customTemplates]);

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

  const filteredPoolItems = useMemo(() => {
    const keyword = poolSearch.trim().toLowerCase();
    return taskPool.filter((item) => {
      if (poolKindFilter !== 'all' && item.kind !== poolKindFilter) {
        return false;
      }
      if (!keyword) {
        return true;
      }
      const categoryLabel = getTaskCategoryDefinition(item.category).label.toLowerCase();
      return (
        item.title.toLowerCase().includes(keyword) ||
        (item.notes?.toLowerCase().includes(keyword) ?? false) ||
        categoryLabel.includes(keyword) ||
        matchesSubtaskKeyword(item.subtasks, keyword)
      );
    });
  }, [taskPool, poolSearch, poolKindFilter]);

  const savableTasksCount = useMemo(() => {
    const nowMs = now.getTime();
    return activeProfile.tasks.filter(
      (task) =>
        !(
          task.kind === 'limited' &&
          (Boolean(task.archivedAt) || Date.parse(task.deadlineAt) <= nowMs)
        ),
    ).length;
  }, [activeProfile.tasks, now]);

  if (!open) {
    return null;
  }

  const presetIdSet = new Set(selectedPresetIds);

  const togglePresetItem = (presetId: string) => {
    setSelectedPresetIds((prev) =>
      prev.includes(presetId)
        ? prev.filter((id) => id !== presetId)
        : [...prev, presetId],
    );
  };

  const togglePresetGroup = (groupId: PresetGroupId) => {
    const groupIds = getPresetsByGroup(groupId).map((item) => item.id);
    const allSelected = groupIds.every((id) => presetIdSet.has(id));
    if (allSelected) {
      setSelectedPresetIds((prev) => prev.filter((id) => !groupIds.includes(id)));
    } else {
      setSelectedPresetIds((prev) => [...new Set([...prev, ...groupIds])]);
    }
  };

  const handleImportSelectedPresets = () => {
    if (selectedPresetIds.length === 0) {
      return;
    }
    onImportPresets(selectedPresetIds);
    onClose();
  };

  const handleSaveCustomTemplateSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTemplateError(null);
    const trimmed = templateName.trim();
    if (!trimmed) {
      setTemplateError('请输入自定义模板名称。');
      return;
    }
    if (savableTasksCount === 0) {
      setTemplateError('当前 Profile 还没有可保存的任务。');
      return;
    }
    onSaveCustomTemplate({
      name: trimmed,
      description: templateDesc.trim() || undefined,
    });
    setTemplateName('');
    setTemplateDesc('');
  };

  const toggleCustomTemplateItem = (templateId: string, index: number) => {
    setCustomSelections((prev) => {
      const current = prev[templateId] ?? [];
      const exists = current.includes(index);
      return {
        ...prev,
        [templateId]: exists
          ? current.filter((idx) => idx !== index)
          : [...current, index].sort((a, b) => a - b),
      };
    });
  };

  const toggleAllCustomTemplateItems = (tpl: CustomTemplate) => {
    setCustomSelections((prev) => {
      const current = prev[tpl.id] ?? [];
      const allChecked = current.length === tpl.tasks.length;
      return {
        ...prev,
        [tpl.id]: allChecked ? [] : tpl.tasks.map((_, idx) => idx),
      };
    });
  };

  const togglePoolItem = (poolItemId: string) => {
    setSelectedPoolIds((prev) =>
      prev.includes(poolItemId)
        ? prev.filter((id) => id !== poolItemId)
        : [...prev, poolItemId],
    );
  };

  const handleImportSelectedPoolItems = () => {
    if (selectedPoolIds.length === 0) {
      return;
    }
    onImportFromTaskPool(selectedPoolIds);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-import-modal-heading"
      onClick={onClose}
    >
      <div
        className="tactical-card flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border-b-0 shadow-2xl sm:max-h-[92vh] sm:rounded-2xl sm:border-b"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[var(--border-subtle)] sm:hidden" />

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]">
              <Layers className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="template-import-modal-heading"
                className="truncate text-base font-bold text-[var(--text-primary)]"
              >
                导入模板 / 共享任务池
              </h2>
              <p className="truncate text-xs text-[var(--text-muted)]">
                目标角色档案：{activeProfile.name} · 导入后均生成独立任务副本，互不影响
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭模板导入"
            className="shrink-0 rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/60 px-3.5 py-2 sm:px-5 sm:py-2.5">
          <div
            role="tablist"
            aria-label="模板来源切换"
            className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 sm:gap-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'presets'}
              onClick={() => setActiveTab('presets')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition sm:gap-1.5 sm:px-3 sm:text-xs ${
                activeTab === 'presets'
                  ? 'bg-[var(--accent-cyan)] text-slate-950'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sparkles className="hidden h-3.5 w-3.5 shrink-0 sm:inline" aria-hidden="true" />
              <span className="truncate">内置 Last War 预设</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'custom'}
              onClick={() => setActiveTab('custom')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition sm:gap-1.5 sm:px-3 sm:text-xs ${
                activeTab === 'custom'
                  ? 'bg-[var(--accent-cyan)] text-slate-950'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BookmarkPlus className="hidden h-3.5 w-3.5 shrink-0 sm:inline" aria-hidden="true" />
              <span className="truncate">自定义模板 ({customTemplates.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pool'}
              onClick={() => setActiveTab('pool')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition sm:gap-1.5 sm:px-3 sm:text-xs ${
                activeTab === 'pool'
                  ? 'bg-[var(--accent-cyan)] text-slate-950'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Database className="hidden h-3.5 w-3.5 shrink-0 sm:inline" aria-hidden="true" />
              <span className="truncate">公共任务池 ({taskPool.length})</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {activeTab === 'presets' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5">
                <span className="text-xs text-[var(--text-secondary)]">
                  精选游戏核心任务（已选{' '}
                  <strong className="font-mono text-[var(--accent-cyan)]">
                    {selectedPresetIds.length}
                  </strong>{' '}
                  / {BUILTIN_LAST_WAR_PRESETS.length} 项）
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedPresetIds(ALL_PRESET_IDS)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]"
                  >
                    全选预设
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPresetIds([])}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]"
                  >
                    清空选择
                  </button>
                </div>
              </div>

              {BUILTIN_PRESET_GROUPS.map((group) => {
                const items = getPresetsByGroup(group.id);
                const selectedInGroup = items.filter((item) =>
                  presetIdSet.has(item.id),
                ).length;
                const allGroupSelected = selectedInGroup === items.length;

                return (
                  <section
                    key={group.id}
                    aria-label={group.label}
                    className="tactical-card-elevated space-y-2.5 rounded-xl p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={allGroupSelected}
                          onChange={() => togglePresetGroup(group.id)}
                          aria-label={`全选 ${group.label}`}
                          className="h-4 w-4 cursor-pointer accent-[var(--accent-cyan)]"
                        />
                        <div>
                          <div className="text-xs font-bold text-[var(--text-primary)]">
                            {group.label}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {group.subtitle}
                          </div>
                        </div>
                      </label>
                      <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-cyan)]">
                        {selectedInGroup} / {items.length}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {items.map((preset) => {
                        const checked = presetIdSet.has(preset.id);
                        const catDef = getTaskCategoryDefinition(preset.category);
                        return (
                          <label
                            key={preset.id}
                            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition ${
                              checked
                                ? 'border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan-soft)]/30'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-accent)]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePresetItem(preset.id)}
                              aria-label={preset.title}
                              className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent-cyan)]"
                            />
                            <TaskIconBadge
                              icon={preset.icon}
                              title={preset.title}
                              size="xs"
                              className="mt-0.5"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-semibold text-[var(--text-primary)]">
                                  {preset.title}
                                </span>
                                {preset.subtasks && preset.subtasks.length > 0 ? (
                                  <SubtaskCountBadge count={preset.subtasks.length} />
                                ) : (
                                  preset.completionMode.type === 'counter' && (
                                    <span className="rounded bg-[var(--accent-cyan-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-cyan)]">
                                      {preset.completionMode.targetCount}/
                                      {preset.completionMode.targetCount}
                                    </span>
                                  )
                                )}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                <span
                                  className={`rounded border px-1.5 py-0.2 text-[10px] ${catDef.badgeClass}`}
                                >
                                  {catDef.label}
                                </span>
                                <span className="rounded bg-[var(--bg-surface-elevated)] px-1.5 py-0.2 text-[10px] text-[var(--text-muted)]">
                                  {formatRecurrenceSummary(preset.recurrence)}
                                </span>
                              </div>
                              {preset.notes && (
                                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                                  {preset.notes}
                                </p>
                              )}
                              {preset.subtasks && preset.subtasks.length > 0 && (
                                <SubtaskBundleSummary
                                  parentTitle={preset.title}
                                  subtasks={preset.subtasks}
                                />
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {activeTab === 'custom' && (
            <div className="space-y-4">
              {/* Save Active Profile as Custom Template */}
              <form
                onSubmit={handleSaveCustomTemplateSubmit}
                className="tactical-card-elevated space-y-3 rounded-xl p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-[var(--text-primary)]">
                      将当前角色档案另存为自定义模板
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      当前角色「{activeProfile.name}」共有 {savableTasksCount} 项任务可打包保存
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="custom-template-name"
                      className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
                    >
                      自定义模板名称
                    </label>
                    <input
                      id="custom-template-name"
                      type="text"
                      value={templateName}
                      onChange={(event) => setTemplateName(event.target.value)}
                      placeholder="例如：主力号全勤套装、农田小号精简版"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="custom-template-desc"
                      className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
                    >
                      模板说明（可选）
                    </label>
                    <input
                      id="custom-template-desc"
                      type="text"
                      value={templateDesc}
                      onChange={(event) => setTemplateDesc(event.target.value)}
                      placeholder="例如：含每日 5/5 与商店周常"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
                    />
                  </div>
                </div>

                {templateError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-[var(--accent-rose)]/40 bg-[var(--accent-rose-soft)] px-2.5 py-1.5 text-xs text-[var(--accent-rose)]"
                  >
                    {templateError}
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savableTasksCount === 0 || !templateName.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-cyan)] px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>保存当前角色档案为模板</span>
                  </button>
                </div>
              </form>

              {/* Saved Custom Templates List */}
              {customTemplates.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-subtle)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                  暂未保存自定义模板。配置好任意角色档案的任务后，可在上方一键另存供其他角色复用。
                </div>
              ) : (
                <div className="space-y-3">
                  {customTemplates.map((tpl) => {
                    const selectedIndices = customSelections[tpl.id] ?? [];
                    const allSelected = selectedIndices.length === tpl.tasks.length;
                    return (
                      <div
                        key={tpl.id}
                        data-testid={`custom-template-card-${tpl.name}`}
                        className="tactical-card-elevated space-y-2.5 rounded-xl p-3.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-sm font-bold text-[var(--text-primary)]">
                                {tpl.name}
                              </h4>
                              <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-cyan)]">
                                {tpl.tasks.length} 项任务
                              </span>
                            </div>
                            {tpl.description && (
                              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                                {tpl.description}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleAllCustomTemplateItems(tpl)}
                              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                              {allSelected ? '取消全选' : '全选'}
                            </button>
                            <button
                              type="button"
                              disabled={selectedIndices.length === 0}
                              onClick={() => {
                                onImportCustomTemplate(tpl.id, selectedIndices);
                                onClose();
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-cyan)] px-2.5 py-1 text-[11px] font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                              <span>导入所选 ({selectedIndices.length})</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`删除自定义模板 ${tpl.name}`}
                              onClick={() => onDeleteCustomTemplate(tpl.id)}
                              className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--accent-rose-soft)] hover:text-[var(--accent-rose)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {tpl.tasks.map((taskDef, idx) => {
                            const checked = selectedIndices.includes(idx);
                            const hasSubtasks =
                              Boolean(taskDef.subtasks && taskDef.subtasks.length > 0);
                            return (
                              <label
                                key={`${tpl.id}-${idx}`}
                                className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleCustomTemplateItem(tpl.id, idx)}
                                  aria-label={taskDef.title}
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--accent-cyan)]"
                                />
                                <TaskIconBadge
                                  icon={taskDef.icon}
                                  title={taskDef.title}
                                  size="xs"
                                  className="mt-0.5"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="min-w-0 truncate font-medium text-[var(--text-primary)]">
                                      {taskDef.title}
                                    </span>
                                    {hasSubtasks && taskDef.subtasks ? (
                                      <SubtaskCountBadge count={taskDef.subtasks.length} />
                                    ) : (
                                      taskDef.completionMode.type === 'counter' && (
                                        <span className="font-mono text-[10px] text-[var(--accent-cyan)]">
                                          {taskDef.completionMode.targetCount}/
                                          {taskDef.completionMode.targetCount}
                                        </span>
                                      )
                                    )}
                                    <span className="text-[10px] text-[var(--text-muted)]">
                                      {taskDef.kind === 'limited'
                                        ? '限时'
                                        : formatRecurrenceSummary(taskDef.recurrence)}
                                    </span>
                                  </div>
                                  {hasSubtasks && taskDef.subtasks && (
                                    <SubtaskBundleSummary
                                      parentTitle={taskDef.title}
                                      subtasks={taskDef.subtasks}
                                    />
                                  )}
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'pool' && (
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative min-w-[200px] flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={poolSearch}
                    onChange={(event) => setPoolSearch(event.target.value)}
                    aria-label="搜索公共任务池"
                    placeholder="按标题、备注或分类搜索公共任务池..."
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] py-2 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'all', label: '全部' },
                      { id: 'recurring', label: '周期任务' },
                      { id: 'limited', label: '限时活动' },
                    ] as const
                  ).map((filter) => (
                    <button
                      key={filter.id}
                      type="button"
                      aria-pressed={poolKindFilter === filter.id}
                      onClick={() => setPoolKindFilter(filter.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                        poolKindFilter === filter.id
                          ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {filter.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTaskPoolManager();
                    }}
                    className="ml-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]"
                  >
                    管理池内条目
                  </button>
                </div>
              </div>

              {taskPool.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-subtle)] px-4 py-10 text-center text-xs text-[var(--text-muted)]">
                  公共任务池目前为空。在任意角色档案下新建周期任务或限时活动任务时，系统会自动收录到这里供其他角色复用。
                </div>
              ) : filteredPoolItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-subtle)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                  没有匹配「{poolSearch}」的任务池条目。
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredPoolItems.map((item) => {
                    const checked = selectedPoolIds.includes(item.id);
                    const catDef = getTaskCategoryDefinition(item.category);
                    const deadlineSnap =
                      item.kind === 'limited'
                        ? evaluateLimitedDeadline(item.deadlineAt, now, { localTimeZone })
                        : null;
                    return (
                      <label
                        key={item.id}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3.5 py-2.5 transition ${
                          checked
                            ? 'border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan-soft)]/30'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] hover:border-[var(--border-accent)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePoolItem(item.id)}
                          aria-label={item.title}
                          className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent-cyan)]"
                        />
                        <TaskIconBadge
                          icon={item.icon}
                          title={item.title}
                          size="xs"
                          className="mt-0.5"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-[var(--text-primary)]">
                              {item.title}
                            </span>
                            {item.kind === 'limited' ? (
                              <span className="inline-flex items-center gap-0.5 rounded bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-amber)]">
                                <Flame className="h-2.5 w-2.5" aria-hidden="true" />
                                限时活动
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-0.5 rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                                <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                                {formatRecurrenceSummary(item.recurrence)}
                              </span>
                            )}
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] ${catDef.badgeClass}`}
                            >
                              {catDef.label}
                            </span>
                            {item.subtasks && item.subtasks.length > 0 ? (
                              <SubtaskCountBadge count={item.subtasks.length} />
                            ) : (
                              item.completionMode.type === 'counter' && (
                                <span className="rounded bg-[var(--accent-cyan-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-cyan)]">
                                  {item.completionMode.targetCount}/
                                  {item.completionMode.targetCount}
                                </span>
                              )
                            )}
                          </div>
                          {deadlineSnap && (
                            <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                              截止：{deadlineSnap.serverDeadlineLabel} 服（{deadlineSnap.countdownLabel}）
                            </p>
                          )}
                          {item.notes && (
                            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                              {item.notes}
                            </p>
                          )}
                          {item.subtasks && item.subtasks.length > 0 && (
                            <SubtaskBundleSummary
                              parentTitle={item.title}
                              subtasks={item.subtasks}
                            />
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/60 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-3">
          <span className="text-[11px] text-[var(--text-muted)]">
            {activeTab === 'presets'
              ? '导入后可自由在当前角色档案中编辑、暂停或调整顺序'
              : activeTab === 'custom'
                ? '每个自定义模板均可按需勾选导入到其他角色'
                : '导入后将生成当前角色档案独立副本，原任务池条目保持不变'}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
            >
              关闭
            </button>

            {activeTab === 'presets' && (
              <button
                type="button"
                disabled={selectedPresetIds.length === 0}
                onClick={handleImportSelectedPresets}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-cyan)] px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>导入选中任务 ({selectedPresetIds.length})</span>
              </button>
            )}

            {activeTab === 'pool' && (
              <button
                type="button"
                disabled={selectedPoolIds.length === 0}
                onClick={handleImportSelectedPoolItems}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-cyan)] px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>导入选中任务 ({selectedPoolIds.length})</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
