import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import {
  STORAGE_KEY,
  addLimitedTimeTask,
  addRecurringTask,
  createInitialState,
  toggleTaskPaused,
} from './domain/store';
import { createTestEnvironment } from './test/environment';

describe('Mobile Display Optimization — Header Time Switcher, Compact Cards & Action Sheet', () => {
  it('cycles mobile header clock through countdown, server time, and local time and persists across reloads', async () => {
    const user = userEvent.setup();
    const initialNow = '2026-06-15T05:30:00.000Z';
    const env = createTestEnvironment({
      initialNow,
      localTimeZone: 'Asia/Shanghai',
    });

    const { unmount } = render(<App env={env} />);

    // Defaults to Game Day reset countdown
    const switcher = screen.getByTestId('mobile-clock-switcher');
    expect(switcher).toHaveTextContent('重置');
    expect(switcher).toHaveTextContent('20:30:00');
    expect(switcher).toHaveAttribute(
      'aria-label',
      expect.stringContaining('重置倒计时'),
    );

    // 1st click -> Server Time (UTC-2 = 03:30:00)
    await user.click(switcher);
    expect(switcher).toHaveTextContent('服时');
    expect(switcher).toHaveTextContent('03:30:00');
    expect(switcher).toHaveAttribute(
      'aria-label',
      expect.stringContaining('服务器时间'),
    );

    // 2nd click -> Local Time (Asia/Shanghai UTC+8 = 13:30:00)
    await user.click(switcher);
    expect(switcher).toHaveTextContent('本地');
    expect(switcher).toHaveTextContent('13:30:00');
    expect(switcher).toHaveAttribute(
      'aria-label',
      expect.stringContaining('本地时间'),
    );

    // Persists across reload using env.storage
    unmount();
    render(<App env={env} />);
    const reloadedSwitcher = screen.getByTestId('mobile-clock-switcher');
    expect(reloadedSwitcher).toHaveTextContent('本地');
    expect(reloadedSwitcher).toHaveTextContent('13:30:00');

    // 3rd click -> wraps back to countdown
    await user.click(reloadedSwitcher);
    expect(reloadedSwitcher).toHaveTextContent('重置');
    expect(reloadedSwitcher).toHaveTextContent('20:30:00');
  });

  it('shows read-only counter badge on mobile card face and lets users adjust counters repeatedly and edit via the bottom action sheet', async () => {
    const user = userEvent.setup();
    const now = new Date('2026-06-15T05:30:00.000Z');
    const preseeded = addRecurringTask(
      createInitialState(now),
      {
        title: '秘密任务',
        completionMode: { type: 'counter', targetCount: 4 },
      },
      now,
    );
    const taskId = preseeded.profiles[0].tasks[0].id;

    const env = createTestEnvironment({
      initialNow: now,
      initialStorage: { [STORAGE_KEY]: JSON.stringify(preseeded) },
    });

    render(<App env={env} />);

    // Read-only mobile progress badge starts at 0/4
    const badge = screen.getByTestId(`mobile-counter-badge-${taskId}`);
    expect(badge).toHaveTextContent('0/4');

    // Open single right-side action button -> bottom action sheet
    await user.click(screen.getByRole('button', { name: '更多操作 秘密任务' }));
    const sheet = screen.getByRole('dialog', { name: '秘密任务 任务操作' });

    // Tap + twice without closing the sheet
    const incBtn = within(sheet).getByRole('button', { name: '增加 秘密任务 计数' });
    const decBtn = within(sheet).getByRole('button', { name: '减少 秘密任务 计数' });
    await user.click(incBtn);
    await user.click(incBtn);
    expect(within(sheet).getByText('2 / 4')).toBeInTheDocument();
    expect(screen.getByTestId(`mobile-counter-badge-${taskId}`)).toHaveTextContent('2/4');

    // Tap - once
    await user.click(decBtn);
    expect(within(sheet).getByText('1 / 4')).toBeInTheDocument();
    expect(screen.getByTestId(`mobile-counter-badge-${taskId}`)).toHaveTextContent('1/4');

    // Tap Edit -> closes sheet and opens Recurring Task edit modal
    await user.click(within(sheet).getByRole('button', { name: '编辑任务' }));
    expect(
      screen.queryByRole('dialog', { name: '秘密任务 任务操作' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('dialog', { name: /编辑周期任务/ }),
    ).toBeInTheDocument();
  });

  it('requires two-step delete confirmation inside the mobile action sheet and supports paused tasks consistently', async () => {
    const user = userEvent.setup();
    const now = new Date('2026-06-15T05:30:00.000Z');
    let state = createInitialState(now);
    state = addRecurringTask(state, { title: '雷达任务' }, now);
    state = addLimitedTimeTask(
      state,
      {
        title: '限时物资冲刺',
        deadlineAt: '2026-06-16T05:30:00.000Z',
      },
      now,
    );
    state = addRecurringTask(state, { title: '暂停中的任务' }, now);
    const pausedTaskId = state.profiles[0].tasks[2].id;
    state = toggleTaskPaused(state, pausedTaskId, now);

    const env = createTestEnvironment({
      initialNow: now,
      initialStorage: { [STORAGE_KEY]: JSON.stringify(state) },
    });

    render(<App env={env} />);

    // Open Action Sheet for limited task and verify two-step delete
    await user.click(screen.getByRole('button', { name: '更多操作 限时物资冲刺' }));
    const sheet = screen.getByRole('dialog', { name: '限时物资冲刺 任务操作' });

    await user.click(within(sheet).getByRole('button', { name: '删除任务' }));
    // Still present in checklist after 1st click, now showing confirm button
    expect(screen.getByRole('checkbox', { name: '限时物资冲刺' })).toBeInTheDocument();
    const confirmBtn = within(sheet).getByRole('button', {
      name: '再次点击确认删除',
    });

    await user.click(confirmBtn);
    expect(
      screen.queryByRole('dialog', { name: '限时物资冲刺 任务操作' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('限时物资冲刺')).not.toBeInTheDocument();

    // Paused task keeps direct Enable button + mobile overflow button
    const pausedSection = screen.getByLabelText('已暂停任务');
    expect(
      within(pausedSection).getByRole('button', { name: '启用 暂停中的任务' }),
    ).toBeInTheDocument();
    await user.click(
      within(pausedSection).getByRole('button', { name: '更多操作 暂停中的任务' }),
    );
    const pausedSheet = screen.getByRole('dialog', { name: '暂停中的任务 任务操作' });
    await user.click(within(pausedSheet).getByRole('button', { name: '删除任务' }));
    await user.click(
      within(pausedSheet).getByRole('button', { name: '再次点击确认删除' }),
    );
    expect(screen.queryByText('暂停中的任务')).not.toBeInTheDocument();
  });

  it('omits counter stepper in the mobile action sheet for not-scheduled-today Counter Tasks', async () => {
    const user = userEvent.setup();
    // 2026-06-15 is Monday (day 1); schedule task only on Sunday (day 0)
    const now = new Date('2026-06-15T05:30:00.000Z');
    const state = addRecurringTask(
      createInitialState(now),
      {
        title: '周日计次副本',
        recurrence: { type: 'weekdays', weekdays: [0] },
        completionMode: { type: 'counter', targetCount: 3 },
      },
      now,
    );

    const env = createTestEnvironment({
      initialNow: now,
      initialStorage: { [STORAGE_KEY]: JSON.stringify(state) },
    });

    render(<App env={env} />);

    // Expand Not Scheduled Today section
    const unscheduledSection = screen.getByLabelText('非今日排期任务');
    await user.click(
      within(unscheduledSection).getByRole('button', { name: /非今日排期任务/ }),
    );

    // Open mobile overflow sheet for the unscheduled Counter Task
    await user.click(
      within(unscheduledSection).getByRole('button', { name: '更多操作 周日计次副本' }),
    );
    const sheet = screen.getByRole('dialog', { name: '周日计次副本 任务操作' });
    expect(within(sheet).getByText('非今日排期任务')).toBeInTheDocument();
    expect(
      within(sheet).queryByRole('button', { name: /增加 周日计次副本 计数/ }),
    ).not.toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: '编辑任务' })).toBeInTheDocument();
  });
});
