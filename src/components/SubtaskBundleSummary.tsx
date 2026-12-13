import type { TemplateSubtaskDefinition } from '../domain/types';

export function SubtaskCountBadge({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center rounded bg-[var(--accent-cyan-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-cyan)]">
      含 {count} 项子任务
    </span>
  );
}

export function SubtaskBundleSummary({
  parentTitle,
  subtasks,
}: {
  parentTitle: string;
  subtasks: readonly TemplateSubtaskDefinition[];
}) {
  if (subtasks.length === 0) {
    return null;
  }
  return (
    <ul
      className="mt-1.5 flex flex-wrap gap-1"
      aria-label={`${parentTitle} 子任务摘要`}
    >
      {subtasks.map((sub, idx) => (
        <li
          key={`${idx}-${sub.title}`}
          className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]"
        >
          <span>{sub.title}</span>
          <span className="font-mono text-[var(--text-muted)]">
            {sub.completionMode.type === 'counter'
              ? `${sub.completionMode.targetCount}/${sub.completionMode.targetCount}`
              : '勾选'}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function matchesSubtaskKeyword(
  subtasks: readonly TemplateSubtaskDefinition[] | undefined,
  keyword: string,
): boolean {
  if (!subtasks || subtasks.length === 0) {
    return false;
  }
  return subtasks.some(
    (sub) =>
      sub.title.toLowerCase().includes(keyword) ||
      (sub.notes?.toLowerCase().includes(keyword) ?? false),
  );
}
