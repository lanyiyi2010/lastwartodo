import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import {
  STORAGE_KEY,
  addLimitedTimeTask,
  addRecurringTask,
  createInitialState,
} from './domain/store';
import { createTestEnvironment } from './test/environment';
import {
  openCreateLimitedModal,
  openCreateRecurringModal,
  openTopModal,
} from './test/uiHelpers';

describe('Recurring Task Subtasks — End-to-End Integration', () => {
  it('creates, validates, reorders, deletes subtasks in RecurringTaskModal, persists across reload, and reverts cleanly to flat when all subtasks are removed', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    const createDialog = await openCreateRecurringModal(user);
    await user.type(within(createDialog).getByLabelText(/任务标题/), '秘密任务');

    // Standalone parent completion mode is visible before adding subtasks
    expect(
      within(createDialog).getByRole('button', { name: '勾选模式' }),
    ).toBeInTheDocument();

    // Add 3 subtasks
    await user.click(within(createDialog).getByRole('button', { name: /添加子任务/ }));
    expect(
      within(createDialog).queryByRole('button', { name: '勾选模式' }),
    ).not.toBeInTheDocument();
    expect(within(createDialog).getByText(/由全部子任务自动推导/)).toBeInTheDocument();

    await user.type(within(createDialog).getByLabelText('子任务 1 标题'), '发送秘密任务');
    await user.type(within(createDialog).getByLabelText('子任务 1 备注'), '优先金色');
    await user.click(
      within(createDialog).getByRole('button', { name: '子任务 1 计次模式' }),
    );
    const sub1Target = within(createDialog).getByLabelText('子任务 1 目标次数');
    await user.clear(sub1Target);
    await user.type(sub1Target, '5');

    await user.click(within(createDialog).getByRole('button', { name: /添加子任务/ }));
    await user.type(within(createDialog).getByLabelText('子任务 2 标题'), '协助秘密任务');

    await user.click(within(createDialog).getByRole('button', { name: /添加子任务/ }));
    await user.type(within(createDialog).getByLabelText('子任务 3 标题'), '掠夺秘密任务');
    await user.click(
      within(createDialog).getByRole('button', { name: '子任务 3 计次模式' }),
    );
    const sub3Target = within(createDialog).getByLabelText('子任务 3 目标次数');
    await user.clear(sub3Target);
    await user.type(sub3Target, '1000');

    // Validation rejects invalid counter target (> 999)
    await user.click(within(createDialog).getByRole('button', { name: '创建周期任务' }));
    expect(within(createDialog).getByRole('alert')).toHaveTextContent(/1 ~ 999/);

    await user.clear(sub3Target);
    await user.type(sub3Target, '4');

    // Validation rejects empty subtask title
    const sub2Title = within(createDialog).getByLabelText('子任务 2 标题');
    await user.clear(sub2Title);
    await user.click(within(createDialog).getByRole('button', { name: '创建周期任务' }));
    expect(within(createDialog).getByRole('alert')).toHaveTextContent(/子任务/);
    await user.type(sub2Title, '协助秘密任务');

    // Reorder subtask 2 up -> becomes subtask 1
    await user.click(within(createDialog).getByRole('button', { name: '上移子任务 2' }));
    expect(within(createDialog).getByLabelText('子任务 1 标题')).toHaveValue('协助秘密任务');
    expect(within(createDialog).getByLabelText('子任务 2 标题')).toHaveValue('发送秘密任务');

    // Add a 4th subtask and delete it
    await user.click(within(createDialog).getByRole('button', { name: /添加子任务/ }));
    await user.type(within(createDialog).getByLabelText('子任务 4 标题'), '临时子项');
    await user.click(within(createDialog).getByRole('button', { name: '删除子任务 4' }));
    expect(within(createDialog).queryByLabelText('子任务 4 标题')).not.toBeInTheDocument();

    // Submit creation
    await user.click(within(createDialog).getByRole('button', { name: '创建周期任务' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Reload from env.storage and reopen Edit modal to verify persistence
    unmount();
    render(<App env={env} />);

    await user.click(screen.getByRole('button', { name: '编辑 秘密任务' }));
    const editDialog = screen.getByRole('dialog', { name: /编辑周期任务/ });
    expect(within(editDialog).getByLabelText('子任务 1 标题')).toHaveValue('协助秘密任务');
    expect(within(editDialog).getByLabelText('子任务 2 标题')).toHaveValue('发送秘密任务');
    expect(within(editDialog).getByLabelText('子任务 2 备注')).toHaveValue('优先金色');
    expect(within(editDialog).getByLabelText('子任务 2 目标次数')).toHaveValue(5);
    expect(within(editDialog).getByLabelText('子任务 3 标题')).toHaveValue('掠夺秘密任务');
    expect(within(editDialog).getByLabelText('子任务 3 目标次数')).toHaveValue(4);

    // Delete all subtasks -> standalone completion mode selector returns
    await user.click(within(editDialog).getByRole('button', { name: '删除子任务 1' }));
    await user.click(within(editDialog).getByRole('button', { name: '删除子任务 1' }));
    await user.click(within(editDialog).getByRole('button', { name: '删除子任务 1' }));

    const counterBtn = within(editDialog).getByRole('button', { name: '计次模式' });
    await user.click(counterBtn);
    const parentTarget = within(editDialog).getByLabelText('目标次数');
    await user.clear(parentTarget);
    await user.type(parentTarget, '4');
    await user.click(within(editDialog).getByRole('button', { name: '保存修改' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('0 / 4')).toBeInTheDocument();
  });

  it('supports inline subtask controls, derived parent batch toggle, expand/collapse defaults without persistence, and expanded progress vs card counts', async () => {
    const user = userEvent.setup();
    const now = new Date('2026-06-15T05:00:00.000Z');
    let state = createInitialState(now);
    state = addRecurringTask(
      state,
      {
        title: '秘密任务',
        category: 'daily',
        subtasks: [
          {
            title: '发送秘密任务',
            notes: '优先金色',
            completionMode: { type: 'counter', targetCount: 5 },
          },
          {
            title: '协助秘密任务',
            completionMode: { type: 'checkbox' },
          },
        ],
      },
      now,
    );
    state = addRecurringTask(
      state,
      { title: '雷达任务', category: 'daily' },
      now,
    );

    const env = createTestEnvironment({
      initialNow: now,
      initialStorage: { [STORAGE_KEY]: JSON.stringify(state) },
    });

    render(<App env={env} />);

    // Progress bar counts expanded subtasks (2 + 1 = 3), while headers & category pills count top-level cards (2)
    const progressSection = screen.getByLabelText('今日进度总览');
    expect(within(progressSection).getByText('0 / 3')).toBeInTheDocument();
    expect(within(progressSection).getByText('0%')).toBeInTheDocument();

    const pendingSection = screen.getByLabelText('待完成任务');
    expect(within(pendingSection).getByText('2')).toBeInTheDocument();

    const filterGroup = screen.getByRole('group', { name: '任务分类筛选' });
    expect(
      within(filterGroup).getByRole('button', { name: /全部\s*2/ }),
    ).toBeInTheDocument();
    expect(
      within(filterGroup).getByRole('button', { name: /每日必做\s*2/ }),
    ).toBeInTheDocument();

    // Pending parent card defaults expanded showing subtask rows and 0/2 badge
    const bundleCard = within(pendingSection)
      .getByText('秘密任务')
      .closest('li')!;
    expect(within(bundleCard).getByText('0/2')).toBeInTheDocument();
    expect(within(bundleCard).getByText('发送秘密任务')).toBeInTheDocument();
    expect(within(bundleCard).getByText('优先金色')).toBeInTheDocument();
    expect(within(bundleCard).getByText('0 / 5')).toBeInTheDocument();
    expect(within(bundleCard).getByText('协助秘密任务')).toBeInTheDocument();

    // Subtask row is not draggable (top-level DnD only)
    const sendSubtaskRow = within(bundleCard)
      .getByText('发送秘密任务')
      .closest('[data-subtask-id]')!;
    expect(sendSubtaskRow).not.toHaveAttribute('draggable', 'true');

    // Single responsive counter stepper (+ and -) on subtask row
    const incBtn = within(bundleCard).getByRole('button', {
      name: '增加 发送秘密任务 计数',
    });
    const decBtn = within(bundleCard).getByRole('button', {
      name: '减少 发送秘密任务 计数',
    });
    await user.click(incBtn);
    expect(within(bundleCard).getByText('1 / 5')).toBeInTheDocument();
    expect(within(bundleCard).getByText('0/2')).toBeInTheDocument();

    // One-click fill counter subtask via its checkbox -> 5/5, badge 1/2, progress 1/3 (33%)
    const sendCheckbox = within(bundleCard).getByRole('checkbox', {
      name: '发送秘密任务',
    });
    await user.click(sendCheckbox);
    expect(within(bundleCard).getByText('5 / 5')).toBeInTheDocument();
    expect(within(bundleCard).getByText('1/2')).toBeInTheDocument();
    expect(within(progressSection).getByText('1 / 3')).toBeInTheDocument();
    expect(within(progressSection).getByText('33%')).toBeInTheDocument();

    // Step down from 5/5 -> 4/5 uncompletes subtask & drops progress back to 0/3
    await user.click(decBtn);
    expect(within(bundleCard).getByText('4 / 5')).toBeInTheDocument();
    expect(within(bundleCard).getByText('0/2')).toBeInTheDocument();
    expect(within(progressSection).getByText('0 / 3')).toBeInTheDocument();

    // Step back up to 5/5 and complete second subtask -> moves to Completed & defaults collapsed
    await user.click(incBtn);
    await user.click(
      within(bundleCard).getByRole('checkbox', { name: '协助秘密任务' }),
    );

    const completedSection = screen.getByLabelText('已完成任务');
    const completedCard = within(completedSection)
      .getByText('秘密任务')
      .closest('li')!;
    expect(within(completedCard).getByText('2/2')).toBeInTheDocument();
    expect(within(completedCard).queryByText('发送秘密任务')).not.toBeInTheDocument();
    expect(within(progressSection).getByText('2 / 3')).toBeInTheDocument();
    expect(within(progressSection).getByText('67%')).toBeInTheDocument();
    expect(within(pendingSection).getByText('1')).toBeInTheDocument();
    expect(within(completedSection).getByText('1')).toBeInTheDocument();

    // Manual expand/collapse toggle works session-locally without writing storage
    const storageBeforeExpand = env.storage.getItem(STORAGE_KEY);
    await user.click(
      within(completedCard).getByRole('button', { name: '展开 秘密任务 子任务' }),
    );
    expect(within(completedCard).getByText('发送秘密任务')).toBeInTheDocument();
    expect(env.storage.getItem(STORAGE_KEY)).toBe(storageBeforeExpand);

    // Parent checkbox when all complete resets all subtasks and returns card expanded to Pending
    await user.click(
      within(completedCard).getByRole('checkbox', { name: '秘密任务' }),
    );
    const pendingBundleAfterReset = within(pendingSection)
      .getByText('秘密任务')
      .closest('li')!;
    expect(within(pendingBundleAfterReset).getByText('0/2')).toBeInTheDocument();
    expect(within(pendingBundleAfterReset).getByText('0 / 5')).toBeInTheDocument();
    expect(within(progressSection).getByText('0 / 3')).toBeInTheDocument();

    // Parent checkbox when incomplete completes all subtasks at once and collapses in Completed
    await user.click(
      within(pendingBundleAfterReset).getByRole('checkbox', { name: '秘密任务' }),
    );
    const completedAfterBatch = within(screen.getByLabelText('已完成任务'))
      .getByText('秘密任务')
      .closest('li')!;
    expect(within(completedAfterBatch).getByText('2/2')).toBeInTheDocument();
    expect(within(completedAfterBatch).queryByText('发送秘密任务')).not.toBeInTheDocument();
    expect(within(progressSection).getByText('2 / 3')).toBeInTheDocument();
  });

  it('handles mobile action sheet without parent counter, renders read-only subtask counts in inactive sections, and resets subtasks with expanded history on UTC-2 Game Day rollover', async () => {
    const user = userEvent.setup();
    // 2026-06-15 is Monday (weekday = 1)
    const day1 = new Date('2026-06-15T05:00:00.000Z');
    let state = createInitialState(day1);
    state = addRecurringTask(
      state,
      {
        title: '军用卡车',
        subtasks: [
          { title: '派遣军用卡车', completionMode: { type: 'counter', targetCount: 4 } },
          { title: '掠夺卡车', completionMode: { type: 'checkbox' } },
        ],
      },
      day1,
    );
    state = addRecurringTask(
      state,
      {
        title: '暂停组合',
        paused: true,
        subtasks: [
          { title: '暂停项A', completionMode: { type: 'checkbox' } },
          { title: '暂停项B', completionMode: { type: 'checkbox' } },
        ],
      },
      day1,
    );
    state = addRecurringTask(
      state,
      {
        title: '周末组合',
        recurrence: { type: 'weekdays', weekdays: [0] }, // Sunday only
        subtasks: [
          { title: '周末项1', completionMode: { type: 'checkbox' } },
          { title: '周末项2', completionMode: { type: 'checkbox' } },
          { title: '周末项3', completionMode: { type: 'checkbox' } },
        ],
      },
      day1,
    );

    const env = createTestEnvironment({
      initialNow: day1,
      initialStorage: { [STORAGE_KEY]: JSON.stringify(state) },
    });

    render(<App env={env} />);

    // Mobile ... action sheet omits parent counter stepper while preserving edit/delete
    await user.click(screen.getByRole('button', { name: '更多操作 军用卡车' }));
    const sheet = screen.getByRole('dialog', { name: '军用卡车 任务操作' });
    expect(
      within(sheet).queryByRole('button', { name: /增加 军用卡车 计数/ }),
    ).not.toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: '编辑任务' })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: '删除任务' })).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: '关闭任务操作面板' }));

    // Paused & Not Scheduled Today sections show read-only subtask counts
    const pausedSection = screen.getByLabelText('已暂停任务');
    expect(within(pausedSection).getByText('含 2 项子任务')).toBeInTheDocument();

    const unscheduledSection = screen.getByLabelText('非今日排期任务');
    await user.click(
      within(unscheduledSection).getByRole('button', { name: /非今日排期任务/ }),
    );
    expect(within(unscheduledSection).getByText('含 3 项子任务')).toBeInTheDocument();

    // Complete 1 of 2 subtasks (1/2 = 50%), then cross UTC-2 Game Day rollover
    await user.click(screen.getByRole('checkbox', { name: '掠夺卡车' }));
    const progressSection = screen.getByLabelText('今日进度总览');
    expect(within(progressSection).getByText('1 / 2')).toBeInTheDocument();
    expect(within(progressSection).getByText('50%')).toBeInTheDocument();

    // Advance into Game Day 2026-06-16 (2026-06-16T02:05:00Z = 00:05 Server Time)
    act(() => {
      env.clock.setNow('2026-06-16T02:05:00.000Z');
    });

    expect(within(progressSection).getByText('0 / 2')).toBeInTheDocument();
    expect(within(progressSection).getByText('0%')).toBeInTheDocument();
    expect(screen.getByText('0/2')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '掠夺卡车' })).not.toBeChecked();

    // 7-day history modal shows yesterday's expanded snapshot (50%)
    const historyDialog = await openTopModal(user, '近7天完成率');
    expect(within(historyDialog).getByText('06-15')).toBeInTheDocument();
    expect(within(historyDialog).getByText('50%')).toBeInTheDocument();
  });
});

describe('Limited-Time Event Task Subtasks — End-to-End Integration', () => {
  it('creates, validates, reorders, deletes subtasks in LimitedTimeTaskModal, persists across reload, and reverts cleanly to flat when all subtasks are removed', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    const createDialog = await openCreateLimitedModal(user);
    await user.type(within(createDialog).getByLabelText(/限时任务标题/), '周年庆典');

    // Standalone parent completion mode is visible before adding subtasks
    expect(
      within(createDialog).getByRole('button', { name: '勾选模式' }),
    ).toBeInTheDocument();

    // Add subtasks -> parent standalone completion mode is hidden
    await user.click(within(createDialog).getByRole('button', { name: /添加子任务/ }));
    expect(
      within(createDialog).queryByRole('button', { name: '勾选模式' }),
    ).not.toBeInTheDocument();
    expect(within(createDialog).getByText(/由全部子任务自动推导/)).toBeInTheDocument();

    await user.type(within(createDialog).getByLabelText('子任务 1 标题'), '累计消耗体力');
    await user.type(within(createDialog).getByLabelText('子任务 1 备注'), '优先活动副本');
    await user.click(
      within(createDialog).getByRole('button', { name: '子任务 1 计次模式' }),
    );
    const sub1Target = within(createDialog).getByLabelText('子任务 1 目标次数');
    await user.clear(sub1Target);
    await user.type(sub1Target, '1000');

    await user.click(within(createDialog).getByRole('button', { name: /添加子任务/ }));
    await user.type(within(createDialog).getByLabelText('子任务 2 标题'), '分享庆典海报');

    // Rejects invalid counter target (> 999)
    await user.click(within(createDialog).getByRole('button', { name: '创建限时任务' }));
    expect(within(createDialog).getByRole('alert')).toHaveTextContent(/1 ~ 999/);
    await user.clear(sub1Target);
    await user.type(sub1Target, '5');

    // Rejects empty subtask title
    const sub2Title = within(createDialog).getByLabelText('子任务 2 标题');
    await user.clear(sub2Title);
    await user.click(within(createDialog).getByRole('button', { name: '创建限时任务' }));
    expect(within(createDialog).getByRole('alert')).toHaveTextContent(/子任务/);
    await user.type(sub2Title, '分享庆典海报');

    // Reorder subtask 2 up -> becomes subtask 1
    await user.click(within(createDialog).getByRole('button', { name: '上移子任务 2' }));
    expect(within(createDialog).getByLabelText('子任务 1 标题')).toHaveValue('分享庆典海报');
    expect(within(createDialog).getByLabelText('子任务 2 标题')).toHaveValue('累计消耗体力');

    // Add a 3rd subtask and delete it
    await user.click(within(createDialog).getByRole('button', { name: /添加子任务/ }));
    await user.type(within(createDialog).getByLabelText('子任务 3 标题'), '临时子项');
    await user.click(within(createDialog).getByRole('button', { name: '删除子任务 3' }));
    expect(within(createDialog).queryByLabelText('子任务 3 标题')).not.toBeInTheDocument();

    await user.click(within(createDialog).getByRole('button', { name: '创建限时任务' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Reload from env.storage and reopen Edit modal to verify persistence
    unmount();
    render(<App env={env} />);

    await user.click(screen.getByRole('button', { name: '编辑 周年庆典' }));
    const editDialog = screen.getByRole('dialog', { name: /编辑限时活动任务/ });
    expect(within(editDialog).getByLabelText('子任务 1 标题')).toHaveValue('分享庆典海报');
    expect(within(editDialog).getByLabelText('子任务 2 标题')).toHaveValue('累计消耗体力');
    expect(within(editDialog).getByLabelText('子任务 2 备注')).toHaveValue('优先活动副本');
    expect(within(editDialog).getByLabelText('子任务 2 目标次数')).toHaveValue(5);

    // Clear all subtasks -> standalone completion mode returns and reverts cleanly to flat
    await user.click(within(editDialog).getByRole('button', { name: '删除子任务 1' }));
    await user.click(within(editDialog).getByRole('button', { name: '删除子任务 1' }));

    await user.click(within(editDialog).getByRole('button', { name: '计次模式' }));
    const parentTarget = within(editDialog).getByLabelText('目标次数');
    await user.clear(parentTarget);
    await user.type(parentTarget, '4');
    await user.click(within(editDialog).getByRole('button', { name: '保存修改' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('0 / 4')).toBeInTheDocument();
  });

  it('supports limited subtask inline controls, progress preservation on edit, cross-day persistence, auto-archive, ArchivedLimitedDrawer indicator, restore reset, and expanded progress/history', async () => {
    const user = userEvent.setup();
    const day1 = new Date('2026-06-15T05:00:00.000Z'); // Game Day 2026-06-15
    let state = createInitialState(day1);
    state = addLimitedTimeTask(
      state,
      {
        title: '周年庆典',
        category: 'event',
        deadlineAt: '2026-06-20T02:00:00.000Z',
        subtasks: [
          {
            title: '累计消耗体力',
            notes: '优先活动副本',
            completionMode: { type: 'counter', targetCount: 5 },
          },
          {
            title: '分享庆典海报',
            completionMode: { type: 'checkbox' },
          },
        ],
      },
      day1,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '短期限时冲刺',
        category: 'event',
        deadlineAt: '2026-06-16T01:00:00.000Z', // expires before Day 2 (2026-06-16T02:05Z)
        subtasks: [
          { title: '挑战首领', completionMode: { type: 'checkbox' } },
          { title: '开启宝箱', completionMode: { type: 'counter', targetCount: 2 } },
        ],
      },
      day1,
    );

    const env = createTestEnvironment({
      initialNow: day1,
      initialStorage: { [STORAGE_KEY]: JSON.stringify(state) },
    });

    render(<App env={env} />);

    // Progress bar counts expanded limited subtasks (2 + 2 = 4), while headers/pills count top-level cards (2)
    const progressSection = screen.getByLabelText('今日进度总览');
    expect(within(progressSection).getByText('0 / 4')).toBeInTheDocument();

    const pendingSection = screen.getByLabelText('待完成任务');
    expect(within(pendingSection).getByText('2')).toBeInTheDocument();
    const filterGroup = screen.getByRole('group', { name: '任务分类筛选' });
    expect(
      within(filterGroup).getByRole('button', { name: /全部\s*2/ }),
    ).toBeInTheDocument();

    // Pending limited parent card defaults expanded with 0/2 badge and inline controls
    const eventCard = within(pendingSection).getByText('周年庆典').closest('li')!;
    expect(within(eventCard).getByText('0/2')).toBeInTheDocument();
    expect(within(eventCard).getByText('累计消耗体力')).toBeInTheDocument();
    expect(within(eventCard).getByText('优先活动副本')).toBeInTheDocument();
    expect(within(eventCard).getByText('0 / 5')).toBeInTheDocument();
    expect(within(eventCard).getByText('分享庆典海报')).toBeInTheDocument();

    // Mobile ... action sheet omits parent counter stepper
    await user.click(screen.getByRole('button', { name: '更多操作 周年庆典' }));
    const sheet = screen.getByRole('dialog', { name: '周年庆典 任务操作' });
    expect(
      within(sheet).queryByRole('button', { name: /增加 周年庆典 计数/ }),
    ).not.toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: '关闭任务操作面板' }));

    // Step counter subtask +2/-1 -> 1 / 5 and check checkbox subtask -> 1/2 badge, 1 / 4 progress
    await user.click(
      within(eventCard).getByRole('button', { name: '增加 累计消耗体力 计数' }),
    );
    await user.click(
      within(eventCard).getByRole('button', { name: '增加 累计消耗体力 计数' }),
    );
    await user.click(
      within(eventCard).getByRole('button', { name: '减少 累计消耗体力 计数' }),
    );
    await user.click(
      within(eventCard).getByRole('checkbox', { name: '分享庆典海报' }),
    );
    expect(within(eventCard).getByText('1 / 5')).toBeInTheDocument();
    expect(within(eventCard).getByText('1/2')).toBeInTheDocument();
    expect(within(progressSection).getByText('1 / 4')).toBeInTheDocument();

    // Editing limited-time task preserves existing subtask progress by ID!
    await user.click(within(eventCard).getByRole('button', { name: '编辑 周年庆典' }));
    const editDialog = screen.getByRole('dialog', { name: /编辑限时活动任务/ });
    await user.click(within(editDialog).getByRole('button', { name: /添加子任务/ }));
    await user.type(within(editDialog).getByLabelText('子任务 3 标题'), '每日签到');
    await user.click(within(editDialog).getByRole('button', { name: '保存修改' }));

    const eventCardAfterEdit = within(pendingSection)
      .getByText('周年庆典')
      .closest('li')!;
    expect(within(eventCardAfterEdit).getByText('1 / 5')).toBeInTheDocument();
    expect(within(eventCardAfterEdit).getByRole('checkbox', { name: '分享庆典海报' })).toBeChecked();
    expect(within(eventCardAfterEdit).getByText('1/3')).toBeInTheDocument();
    expect(within(progressSection).getByText('1 / 5')).toBeInTheDocument();

    // Advance across UTC-2 Game Day rollover to Day 2 (2026-06-16T02:05:00Z):
    // - 周年庆典 subtask progress persists (1 / 5 and checked!)
    // - 短期限时冲刺 expired incomplete -> auto-archived with reason 'expired'
    act(() => {
      env.clock.setNow('2026-06-16T02:05:00.000Z');
    });

    const eventCardDay2 = within(screen.getByLabelText('待完成任务'))
      .getByText('周年庆典')
      .closest('li')!;
    expect(within(eventCardDay2).getByText('1 / 5')).toBeInTheDocument();
    expect(within(eventCardDay2).getByRole('checkbox', { name: '分享庆典海报' })).toBeChecked();
    expect(within(eventCardDay2).getByText('1/3')).toBeInTheDocument();
    expect(within(progressSection).getByText('1 / 3')).toBeInTheDocument();

    // Archived drawer shows 短期限时冲刺 as 已过期 with 含 2 项子任务 and disabled 恢复
    const archivedSection = screen.getByLabelText('已结束与已归档限时任务');
    await user.click(within(archivedSection).getByRole('button', { name: /已结束 \/ 已归档限时活动任务/ }));
    const expiredArchivedRow = within(archivedSection)
      .getByText('短期限时冲刺')
      .closest('li')!;
    expect(within(expiredArchivedRow).getByText('已过期')).toBeInTheDocument();
    expect(within(expiredArchivedRow).getByText('含 2 项子任务')).toBeInTheDocument();
    expect(
      within(expiredArchivedRow).getByRole('button', { name: '恢复 短期限时冲刺' }),
    ).toBeDisabled();

    // Complete remaining subtasks on Day 2 via parent checkbox -> moves to Completed collapsed (3/3)
    await user.click(within(eventCardDay2).getByRole('checkbox', { name: '周年庆典' }));
    const completedSection = screen.getByLabelText('已完成任务');
    const completedEventCard = within(completedSection)
      .getByText('周年庆典')
      .closest('li')!;
    expect(within(completedEventCard).getByText('3/3')).toBeInTheDocument();
    expect(within(completedEventCard).queryByText('累计消耗体力')).not.toBeInTheDocument();
    expect(within(progressSection).getByText('3 / 3')).toBeInTheDocument();

    // Expand completed card and decrement counter -> clears parent completion & returns to Pending
    await user.click(
      within(completedEventCard).getByRole('button', { name: '展开 周年庆典 子任务' }),
    );
    await user.click(
      within(completedEventCard).getByRole('button', { name: '减少 累计消耗体力 计数' }),
    );
    const returnedCard = within(screen.getByLabelText('待完成任务'))
      .getByText('周年庆典')
      .closest('li')!;
    expect(within(returnedCard).getByText('4 / 5')).toBeInTheDocument();
    expect(within(returnedCard).getByText('2/3')).toBeInTheDocument();

    // Complete again via parent checkbox before Day 3 rollover
    await user.click(within(returnedCard).getByRole('checkbox', { name: '周年庆典' }));
    expect(within(progressSection).getByText('3 / 3')).toBeInTheDocument();

    // Advance to Day 3 (2026-06-17T02:05:00Z):
    // - 周年庆典 auto-archives with reason 'completed' and 含 3 项子任务
    // - Day 3 progress drops to 0 / 0
    // - 7-day history reflects Day 2's 100% completion
    act(() => {
      env.clock.setNow('2026-06-17T02:05:00.000Z');
    });

    expect(within(progressSection).getByText('0 / 0')).toBeInTheDocument();
    const archivedDay3 = screen.getByLabelText('已结束与已归档限时任务');
    const completedArchivedRow = within(archivedDay3)
      .getByText('周年庆典')
      .closest('li')!;
    expect(within(completedArchivedRow).getByText('已完成')).toBeInTheDocument();
    expect(within(completedArchivedRow).getByText('含 3 项子任务')).toBeInTheDocument();

    // Restore unexpired archived 周年庆典 -> returns expanded to Pending with all subtasks reset to 0 / unchecked
    await user.click(
      within(completedArchivedRow).getByRole('button', { name: '恢复 周年庆典' }),
    );
    const restoredCard = within(screen.getByLabelText('待完成任务'))
      .getByText('周年庆典')
      .closest('li')!;
    expect(within(restoredCard).getByText('0/3')).toBeInTheDocument();
    expect(within(restoredCard).getByText('0 / 5')).toBeInTheDocument();
    expect(within(restoredCard).getByRole('checkbox', { name: '分享庆典海报' })).not.toBeChecked();
    expect(within(restoredCard).getByRole('checkbox', { name: '每日签到' })).not.toBeChecked();
    expect(within(progressSection).getByText('0 / 3')).toBeInTheDocument();

    // 7-day history modal shows Day 2 (06-16) 100%
    const historyDialog = await openTopModal(user, '近7天完成率');
    expect(within(historyDialog).getByText('06-16')).toBeInTheDocument();
    expect(within(historyDialog).getByText('100%')).toBeInTheDocument();
  });
});
