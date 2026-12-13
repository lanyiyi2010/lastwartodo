import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { STORAGE_KEY, addRecurringTask, createInitialState } from './domain/store';
import { createTestEnvironment } from './test/environment';
import { openCreateRecurringModal, openTopModal } from './test/uiHelpers';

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
