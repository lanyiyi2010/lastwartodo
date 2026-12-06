import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import {
  STORAGE_KEY,
  addRecurringTask,
  createInitialState,
  updateSettings,
} from './domain/store';
import { createTestEnvironment } from './test/environment';

describe('Per-Task Independent Cycle Toggle & Quick Cycle Position Controls', () => {
  it('enables independent cycle on a weekOfCycle task, isolates it from global anchor changes, persists across reloads, and reverts cleanly when toggled off', async () => {
    const user = userEvent.setup();
    // 2026-06-15 is Monday; global anchor 2026-06-01 puts 2026-06-15 in Week 3 of a 3-week cycle
    const now = new Date('2026-06-15T05:30:00.000Z');
    let state = createInitialState(now);
    state = updateSettings(state, { cycleAnchorWeekStart: '2026-06-01' }, now);
    state = addRecurringTask(
      state,
      {
        title: '风暴竞技场',
        recurrence: { type: 'weekOfCycle', cycleWeeks: 3, activeWeeks: [1] },
      },
      now,
    );
    state = addRecurringTask(
      state,
      {
        title: '全局跟随任务',
        recurrence: { type: 'weekOfCycle', cycleWeeks: 3, activeWeeks: [1] },
      },
      now,
    );

    const env = createTestEnvironment({
      initialNow: now,
      initialStorage: { [STORAGE_KEY]: JSON.stringify(state) },
    });

    const { unmount } = render(<App env={env} />);

    // Both tasks start in Not Scheduled Today because global anchor puts today in Week 3
    const unscheduledSection = screen.getByLabelText('非今日排期任务');
    await user.click(
      within(unscheduledSection).getByRole('button', { name: /非今日排期任务/ }),
    );
    expect(within(unscheduledSection).getByText('风暴竞技场')).toBeInTheDocument();

    // Edit 风暴竞技场 and enable independent cycle
    await user.click(
      within(unscheduledSection).getByRole('button', { name: '编辑 风暴竞技场' }),
    );
    const editDialog = screen.getByRole('dialog', { name: /编辑周期任务/ });

    const independentToggle = within(editDialog).getByRole('checkbox', {
      name: '开启任务独立循环',
    });
    expect(independentToggle).not.toBeChecked();

    // Toggling ON smoothly inherits current global Week 3 (still inactive today)
    await user.click(independentToggle);
    expect(independentToggle).toBeChecked();
    expect(
      within(editDialog).getByRole('button', { name: '本周设为第 3 周' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(within(editDialog).getByText('今日不生效')).toBeInTheDocument();

    // Quickly set this week to Week 1 -> live preview immediately flips to 今日生效
    await user.click(
      within(editDialog).getByRole('button', { name: '本周设为第 1 周' }),
    );
    expect(
      within(editDialog).getByRole('button', { name: '本周设为第 1 周' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(within(editDialog).getByText('今日生效')).toBeInTheDocument();

    await user.click(within(editDialog).getByRole('button', { name: /保存修改/ }));

    // 风暴竞技场 is now active today with the 独立 badge
    const pendingList = screen.getByRole('list', { name: '待完成任务列表' });
    expect(within(pendingList).getByText('风暴竞技场')).toBeInTheDocument();
    expect(within(pendingList).getByText('独立')).toBeInTheDocument();

    // Changing global cycle anchor in Settings moves 全局跟随任务, NOT 风暴竞技场
    await user.click(screen.getByRole('button', { name: '打开设置' }));
    const settingsDialog = screen.getByRole('dialog', { name: /全局设置/ });
    await user.click(
      within(settingsDialog).getByRole('button', { name: /本周设为第 1 周/ }),
    );
    await user.click(within(settingsDialog).getByRole('button', { name: '关闭设置' }));

    // Now both tasks are active; shift global anchor back to Week 2 -> 全局跟随任务 leaves, 风暴竞技场 stays!
    await user.click(screen.getByRole('button', { name: '打开设置' }));
    const settingsDialog2 = screen.getByRole('dialog', { name: /全局设置/ });
    await user.click(
      within(settingsDialog2).getByRole('button', { name: /本周设为第 2 周/ }),
    );
    await user.click(within(settingsDialog2).getByRole('button', { name: '关闭设置' }));

    expect(
      within(screen.getByRole('list', { name: '待完成任务列表' })).getByText(
        '风暴竞技场',
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: '待完成任务列表' })).queryByText(
        '全局跟随任务',
      ),
    ).not.toBeInTheDocument();

    // Persists across reload
    unmount();
    render(<App env={env} />);
    const reloadedPending = screen.getByRole('list', { name: '待完成任务列表' });
    expect(within(reloadedPending).getByText('风暴竞技场')).toBeInTheDocument();
    expect(within(reloadedPending).getByText('独立')).toBeInTheDocument();

    // Turning independent toggle OFF reverts cleanly to global Week 2 (moves back to Not Scheduled Today)
    await user.click(screen.getByRole('button', { name: '编辑 风暴竞技场' }));
    const reopenDialog = screen.getByRole('dialog', { name: /编辑周期任务/ });
    const reopenToggle = within(reopenDialog).getByRole('checkbox', {
      name: '开启任务独立循环',
    });
    expect(reopenToggle).toBeChecked();
    await user.click(reopenToggle);
    expect(reopenToggle).not.toBeChecked();
    await user.click(within(reopenDialog).getByRole('button', { name: /保存修改/ }));

    expect(screen.queryByRole('list', { name: '待完成任务列表' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('非今日排期任务')).toBeInTheDocument();
  });

  it('supports quick day-position pickers for short (<= 14d) and long (> 14d) everyNDays tasks with bidirectional date sync', async () => {
    const user = userEvent.setup();
    const now = new Date('2026-06-15T05:30:00.000Z');
    const env = createTestEnvironment({ initialNow: now });

    render(<App env={env} />);

    // Open Add Task -> Create Recurring Task
    await user.click(screen.getByRole('button', { name: '新增任务' }));
    const addHub = screen.getByRole('dialog', { name: /新增任务/ });
    await user.click(
      within(addHub).getByRole('button', { name: /新建周期 \/ 计次任务/ }),
    );

    const dialog = screen.getByRole('dialog', { name: /新建周期 \/ 计次任务/ });
    await user.type(within(dialog).getByLabelText('任务标题'), '元帅护卫');
    await user.selectOptions(
      within(dialog).getByLabelText(/循环规则/),
      'everyNDays',
    );

    const intervalInput = within(dialog).getByLabelText('间隔游戏日天数 (N)');
    await user.clear(intervalInput);
    await user.type(intervalInput, '3');

    // Short interval (3 <= 14): click 第 2 天 -> anchor becomes yesterday (2026-06-14), next trigger in 2 days
    await user.click(within(dialog).getByRole('button', { name: '第 2 天' }));
    expect(within(dialog).getByLabelText('基准游戏日')).toHaveValue('2026-06-14');
    expect(within(dialog).getByText(/距下次触发还有/)).toBeInTheDocument();

    // Long interval (20 > 14): switches to numeric input + quick reset to Day 1
    await user.clear(intervalInput);
    await user.type(intervalInput, '20');
    const longDayInput = within(dialog).getByLabelText('今天是本周期第');
    expect(longDayInput).toHaveValue(2);

    await user.click(
      within(dialog).getByRole('button', { name: '设为今日触发（第 1 天）' }),
    );
    expect(within(dialog).getByLabelText('基准游戏日')).toHaveValue('2026-06-15');
    expect(within(dialog).getByText('今日生效')).toBeInTheDocument();

    // Save and verify active today
    await user.click(within(dialog).getByRole('button', { name: /创建周期任务/ }));
    expect(
      within(screen.getByRole('list', { name: '待完成任务列表' })).getByText(
        '元帅护卫',
      ),
    ).toBeInTheDocument();
  });
});
