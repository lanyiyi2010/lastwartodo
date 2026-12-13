import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import {
  STORAGE_KEY,
  addLimitedTimeTask,
  addRecurringTask,
  adjustCounterTask,
  createInitialState,
  saveState,
  toggleTaskCompletion,
} from './domain/store';
import { createTestEnvironment } from './test/environment';
import { openTaskPoolManagerFromHeader } from './test/uiHelpers';

describe('Convert & Absorb Flat Tasks — End-to-End Integration', () => {
  it('converts a flat recurring task into its first subtask, absorbs eligible flat recurring tasks with live progress, preserves cancel safety, and hides convert/absorb when editing Task Pool items', async () => {
    const user = userEvent.setup();
    const now = new Date('2026-06-15T05:00:00.000Z');
    const env = createTestEnvironment({ initialNow: now.toISOString() });

    let state = createInitialState(now);
    state = addRecurringTask(
      state,
      {
        title: '发送秘密任务',
        notes: '优先金色',
        completionMode: { type: 'counter', targetCount: 5 },
      },
      now,
    );
    state = addRecurringTask(
      state,
      {
        title: '掠夺秘密任务',
        notes: '每日4次',
        completionMode: { type: 'counter', targetCount: 4 },
      },
      now,
    );
    state = addRecurringTask(
      state,
      {
        title: '协助秘密任务',
        completionMode: { type: 'checkbox' },
      },
      now,
    );
    state = addRecurringTask(
      state,
      {
        title: '已打包周期任务',
        subtasks: [{ title: '已有子项', completionMode: { type: 'checkbox' } }],
      },
      now,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '无关限时任务',
        completionMode: { type: 'checkbox' },
        deadlineAt: '2026-06-20T01:59:59.000Z',
      },
      now,
    );

    const [sendTask, plunderTask, assistTask] = state.profiles[0].tasks;
    state = adjustCounterTask(state, sendTask.id, 3, now);
    state = adjustCounterTask(state, plunderTask.id, 2, now);
    state = toggleTaskCompletion(state, assistTask.id, now);
    saveState(env.storage, state);

    const { unmount } = render(<App env={env} />);

    // Open Edit modal on flat recurring task "发送秘密任务"
    await user.click(screen.getByRole('button', { name: '编辑 发送秘密任务' }));
    const editDialog = screen.getByRole('dialog', { name: /编辑周期任务/ });

    // Convert button is visible
    const convertBtn = within(editDialog).getByRole('button', {
      name: '将当前任务转为首条子任务',
    });

    // Absorb picker strictly shows only eligible flat recurring tasks (excludes self, bundled, and limited)
    const absorbGroup = within(editDialog).getByRole('group', {
      name: '吸纳已有任务为子任务',
    });
    expect(
      within(absorbGroup).getByRole('checkbox', { name: /掠夺秘密任务/ }),
    ).toBeInTheDocument();
    expect(
      within(absorbGroup).getByRole('checkbox', { name: /协助秘密任务/ }),
    ).toBeInTheDocument();
    expect(
      within(absorbGroup).queryByRole('checkbox', { name: /发送秘密任务/ }),
    ).not.toBeInTheDocument();
    expect(
      within(absorbGroup).queryByRole('checkbox', { name: /已打包周期任务/ }),
    ).not.toBeInTheDocument();
    expect(
      within(absorbGroup).queryByRole('checkbox', { name: /无关限时任务/ }),
    ).not.toBeInTheDocument();

    // Test cancel safety: convert + check absorb + click 取消 -> nothing changes!
    await user.click(convertBtn);
    expect(within(editDialog).getByLabelText('子任务 1 标题')).toHaveValue('发送秘密任务');
    await user.click(
      within(absorbGroup).getByRole('checkbox', { name: /掠夺秘密任务/ }),
    );
    await user.click(within(editDialog).getByRole('button', { name: '取消' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Original flat tasks and their progress remain untouched
    expect(screen.getByText('发送秘密任务')).toBeInTheDocument();
    expect(screen.getByText('掠夺秘密任务')).toBeInTheDocument();
    expect(screen.getByText('3 / 5')).toBeInTheDocument();
    expect(screen.getByText('2 / 4')).toBeInTheDocument();

    // Reopen Edit, convert current task, absorb both eligible tasks, rename parent, and save
    await user.click(screen.getByRole('button', { name: '编辑 发送秘密任务' }));
    const editDialog2 = screen.getByRole('dialog', { name: /编辑周期任务/ });

    const titleInput = within(editDialog2).getByLabelText(/编辑任务标题/);
    await user.clear(titleInput);
    await user.type(titleInput, '秘密任务合集');

    await user.click(
      within(editDialog2).getByRole('button', { name: '将当前任务转为首条子任务' }),
    );
    expect(within(editDialog2).getByLabelText('子任务 1 标题')).toHaveValue('发送秘密任务');
    expect(within(editDialog2).getByLabelText('子任务 1 备注')).toHaveValue('优先金色');
    expect(within(editDialog2).getByLabelText('子任务 1 目标次数')).toHaveValue(5);

    const absorbGroup2 = within(editDialog2).getByRole('group', {
      name: '吸纳已有任务为子任务',
    });
    await user.click(
      within(absorbGroup2).getByRole('checkbox', { name: /掠夺秘密任务/ }),
    );
    await user.click(
      within(absorbGroup2).getByRole('checkbox', { name: /协助秘密任务/ }),
    );

    await user.click(within(editDialog2).getByRole('button', { name: '保存修改' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Standalone absorbed tasks are gone; parent shows 3 subtasks with preserved progress (1/3 completed)
    expect(screen.getByText('秘密任务合集')).toBeInTheDocument();
    expect(screen.getByText('1/3')).toBeInTheDocument();
    expect(screen.getByText('3 / 5')).toBeInTheDocument();
    expect(screen.getByText('2 / 4')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '编辑 掠夺秘密任务' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '编辑 协助秘密任务' })).not.toBeInTheDocument();

    // Verify persistence and tombstones across reload
    const persistedRaw = JSON.parse(env.storage.getItem(STORAGE_KEY)!);
    expect(
      persistedRaw.tombstones?.tasks?.[`${state.profiles[0].id}:${plunderTask.id}`],
    ).toBeDefined();
    expect(
      persistedRaw.tombstones?.tasks?.[`${state.profiles[0].id}:${assistTask.id}`],
    ).toBeDefined();

    unmount();
    render(<App env={env} />);

    expect(screen.getByText('秘密任务合集')).toBeInTheDocument();
    expect(screen.getByText('1/3')).toBeInTheDocument();

    // Editing a flat Task Pool item must NOT show convert/absorb controls
    const poolDialog = await openTaskPoolManagerFromHeader(user);
    await user.click(
      within(poolDialog).getByRole('button', { name: '编辑任务池条目 掠夺秘密任务' }),
    );
    const poolEditDialog = screen.getByRole('dialog', {
      name: /编辑公共任务池周期任务条目/,
    });
    expect(
      within(poolEditDialog).queryByRole('button', {
        name: '将当前任务转为首条子任务',
      }),
    ).not.toBeInTheDocument();
    expect(
      within(poolEditDialog).queryByRole('group', { name: '吸纳已有任务为子任务' }),
    ).not.toBeInTheDocument();
  });

  it('converts a flat limited-time task into its first subtask, absorbs eligible flat limited-time tasks with cross-day progress, re-derives completion without same-day auto-archive, and preserves cancel safety', async () => {
    const user = userEvent.setup();
    const now = new Date('2026-06-15T05:00:00.000Z');
    const env = createTestEnvironment({ initialNow: now.toISOString() });

    let state = createInitialState(now);
    state = addLimitedTimeTask(
      state,
      {
        title: '战令阶段一',
        notes: '保留进度',
        completionMode: { type: 'counter', targetCount: 5 },
        deadlineAt: '2026-06-20T01:59:59.000Z',
      },
      now,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '战令阶段二',
        notes: '已达成',
        completionMode: { type: 'checkbox' },
        deadlineAt: '2026-06-20T01:59:59.000Z',
      },
      now,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '已归档过期活动',
        completionMode: { type: 'checkbox' },
        deadlineAt: '2026-06-15T03:00:00.000Z',
      },
      now,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '已打包限时活动',
        deadlineAt: '2026-06-20T01:59:59.000Z',
        subtasks: [{ title: '既有子项', completionMode: { type: 'checkbox' } }],
      },
      now,
    );
    state = addRecurringTask(
      state,
      {
        title: '无关周期任务',
        completionMode: { type: 'checkbox' },
      },
      now,
    );

    const [stage1, stage2] = state.profiles[0].tasks;
    state = adjustCounterTask(state, stage1.id, 3, now);
    state = toggleTaskCompletion(state, stage2.id, now);
    saveState(env.storage, state);

    const { unmount } = render(<App env={env} />);

    await user.click(screen.getByRole('button', { name: '编辑 战令阶段一' }));
    const editDialog = screen.getByRole('dialog', { name: /编辑限时活动任务/ });

    // Eligibility check in LimitedTimeTaskModal
    const absorbGroup = within(editDialog).getByRole('group', {
      name: '吸纳已有任务为子任务',
    });
    expect(
      within(absorbGroup).getByRole('checkbox', { name: /战令阶段二/ }),
    ).toBeInTheDocument();
    expect(
      within(absorbGroup).queryByRole('checkbox', { name: /战令阶段一/ }),
    ).not.toBeInTheDocument();
    expect(
      within(absorbGroup).queryByRole('checkbox', { name: /已归档过期活动/ }),
    ).not.toBeInTheDocument();
    expect(
      within(absorbGroup).queryByRole('checkbox', { name: /已打包限时活动/ }),
    ).not.toBeInTheDocument();
    expect(
      within(absorbGroup).queryByRole('checkbox', { name: /无关周期任务/ }),
    ).not.toBeInTheDocument();

    // Cancel safety
    await user.click(
      within(editDialog).getByRole('button', { name: '将当前任务转为首条子任务' }),
    );
    await user.click(
      within(absorbGroup).getByRole('checkbox', { name: /战令阶段二/ }),
    );
    await user.click(within(editDialog).getByRole('button', { name: '取消' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('战令阶段一')).toBeInTheDocument();
    expect(screen.getByText('战令阶段二')).toBeInTheDocument();

    // Reopen, convert + lower target to 3 (so 3/3 complete) + absorb completed stage2 -> parent immediately derives completed without same-day auto-archive
    await user.click(screen.getByRole('button', { name: '编辑 战令阶段一' }));
    const editDialog2 = screen.getByRole('dialog', { name: /编辑限时活动任务/ });

    const titleInput = within(editDialog2).getByLabelText(/编辑限时任务标题/);
    await user.clear(titleInput);
    await user.type(titleInput, '战令总活动');

    await user.click(
      within(editDialog2).getByRole('button', { name: '将当前任务转为首条子任务' }),
    );
    const sub1Target = within(editDialog2).getByLabelText('子任务 1 目标次数');
    await user.clear(sub1Target);
    await user.type(sub1Target, '3');

    const absorbGroup2 = within(editDialog2).getByRole('group', {
      name: '吸纳已有任务为子任务',
    });
    await user.click(
      within(absorbGroup2).getByRole('checkbox', { name: /战令阶段二/ }),
    );

    await user.click(within(editDialog2).getByRole('button', { name: '保存修改' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Absorbed task removed; parent remains active (not auto-archived same-day) in Completed with 2/2
    expect(screen.getByText('战令总活动')).toBeInTheDocument();
    expect(screen.getByText('2/2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '编辑 战令阶段二' })).not.toBeInTheDocument();

    const persistedRaw = JSON.parse(env.storage.getItem(STORAGE_KEY)!);
    const persistedParent = persistedRaw.profiles[0].tasks.find(
      (t: { id: string }) => t.id === stage1.id,
    );
    expect(persistedParent.completedAt).toBeDefined();
    expect(persistedParent.completedGameDay).toBe('2026-06-15');
    expect(persistedParent.archivedAt).toBeUndefined();
    expect(
      persistedRaw.tombstones?.tasks?.[`${state.profiles[0].id}:${stage2.id}`],
    ).toBeDefined();

    // Reload verifies persistence
    unmount();
    render(<App env={env} />);
    expect(screen.getByText('战令总活动')).toBeInTheDocument();
    expect(screen.getByText('2/2')).toBeInTheDocument();
  });
});
