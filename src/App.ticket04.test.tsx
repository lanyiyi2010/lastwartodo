import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { createTestEnvironment } from './test/environment';
import {
  addQuickDailyTask,
  openCreateLimitedModal,
  openCreateRecurringModal,
  openTopModal,
} from './test/uiHelpers';

describe('Ticket 04 — Limited-Time Event Tasks, Pinning, Live Countdown & Auto-Archiving Drawer', () => {
  it('creates, edits, pins Limited-Time Event Tasks above Recurring Tasks, tracks Counter & Checkbox modes, auto-archives on completion/expiration, and supports restore & purge', async () => {
    const user = userEvent.setup();
    // 2026-06-15T14:00:00Z => Server Time (UTC-2) 2026-06-15 12:00:00; Local (Asia/Shanghai UTC+8) 2026-06-15 22:00:00
    const env = createTestEnvironment({
      initialNow: '2026-06-15T14:00:00.000Z',
      localTimeZone: 'Asia/Shanghai',
    });

    render(<App env={env} />);

    // 1. Add a Recurring Task first
    await addQuickDailyTask(user, 'Secret Tasks');

    // 2. Create a Checkbox Limited-Time Event Task expiring in 6 hours (Server 2026-06-15 18:00 / UTC 20:00 / Local 2026-06-16 04:00)
    const limitedDialog1 = await openCreateLimitedModal(user);
    await user.type(within(limitedDialog1).getByLabelText(/限时任务标题/), 'Festival Shop Exchange');
    await user.type(within(limitedDialog1).getByLabelText(/任务备注/), '限时兑换金色碎片');
    const dateInput1 = within(limitedDialog1).getByLabelText(/截止日期/);
    const timeInput1 = within(limitedDialog1).getByLabelText(/截止时间/);
    await user.clear(dateInput1);
    await user.type(dateInput1, '2026-06-15');
    await user.clear(timeInput1);
    await user.type(timeInput1, '18:00');
    await user.click(within(limitedDialog1).getByRole('button', { name: /创建限时任务/ }));

    // 3. Create a Counter Limited-Time Event Task (3/3) expiring in 2 days (Server 2026-06-17 12:00 / Local 2026-06-17 22:00)
    const limitedDialog2 = await openCreateLimitedModal(user);
    await user.type(within(limitedDialog2).getByLabelText(/限时任务标题/), 'Boss Hunt Sprint');
    await user.click(within(limitedDialog2).getByRole('button', { name: /Counter Task 计次模式/ }));
    const targetInput = within(limitedDialog2).getByLabelText(/目标次数/);
    await user.clear(targetInput);
    await user.type(targetInput, '3');
    const dateInput2 = within(limitedDialog2).getByLabelText(/截止日期/);
    const timeInput2 = within(limitedDialog2).getByLabelText(/截止时间/);
    await user.clear(dateInput2);
    await user.type(dateInput2, '2026-06-17');
    await user.clear(timeInput2);
    await user.type(timeInput2, '12:00');
    await user.click(within(limitedDialog2).getByRole('button', { name: /创建限时任务/ }));

    // Verify both Limited-Time Event Tasks are pinned ABOVE Secret Tasks in Pending group
    const checklist = screen.getByLabelText('每日任务清单');
    const items = within(checklist).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(within(items[0]).getByText('Festival Shop Exchange')).toBeInTheDocument();
    expect(within(items[1]).getByText('Boss Hunt Sprint')).toBeInTheDocument();
    expect(within(items[2]).getByText('Secret Tasks')).toBeInTheDocument();

    // Verify live countdown badges & dual Server/Local deadlines
    expect(within(items[0]).getByText(/06:00:00/)).toBeInTheDocument();
    expect(within(items[0]).getByText(/2026-06-15 18:00 服/)).toBeInTheDocument();
    expect(within(items[0]).getByText(/2026-06-16 04:00 本地/)).toBeInTheDocument();
    expect(within(items[1]).getByText(/2天 00:00:00/)).toBeInTheDocument();

    // Top equal-weight progress bar includes both limited tasks + recurring task (0 / 3 = 0%)
    const progressSection = screen.getByLabelText('今日进度总览');
    expect(within(progressSection).getByText('0 / 3')).toBeInTheDocument();
    expect(within(progressSection).getByRole('progressbar', { name: /今日任务进度/ })).toHaveAttribute(
      'aria-valuenow',
      '0',
    );

    // Advance clock by 10 seconds -> countdown updates live
    act(() => {
      env.clock.advanceBy(10_000);
    });
    expect(within(within(checklist).getAllByRole('listitem')[0]).getByText(/05:59:50/)).toBeInTheDocument();

    // 4. Edit Counter Limited-Time Task title
    await user.click(screen.getByRole('button', { name: '编辑 Boss Hunt Sprint' }));
    const editDialog = screen.getByRole('dialog');
    const editTitle = within(editDialog).getByLabelText(/编辑限时任务标题/);
    await user.clear(editTitle);
    await user.type(editTitle, 'Boss Hunt Blitz');
    await user.click(within(editDialog).getByRole('button', { name: /保存修改/ }));
    expect(within(checklist).getByText('Boss Hunt Blitz')).toBeInTheDocument();

    // 5. Increment +1, +1, -1, then check unified left-aligned checkbox on Counter Limited-Time Task -> stays in Completed group today!
    await user.click(screen.getByRole('button', { name: '增加 Boss Hunt Blitz 计数' }));
    await user.click(screen.getByRole('button', { name: '增加 Boss Hunt Blitz 计数' }));
    expect(within(checklist).getByText('2 / 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '减少 Boss Hunt Blitz 计数' }));
    expect(within(checklist).getByText('1 / 3')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Boss Hunt Blitz' }));

    // Boss Hunt Blitz moves into the Completed group for the rest of today, progress is 1 / 3 (33%)
    const completedGroup = screen.getByRole('region', { name: '已完成任务' });
    expect(within(completedGroup).getByText('Boss Hunt Blitz')).toBeInTheDocument();
    expect(within(completedGroup).getByText('3 / 3')).toBeInTheDocument();
    expect(within(progressSection).getByText('1 / 3')).toBeInTheDocument();
    expect(within(progressSection).getByRole('progressbar', { name: /今日任务进度/ })).toHaveAttribute(
      'aria-valuenow',
      '33',
    );

    // 6. Advance clock past Festival Shop Exchange deadline (2026-06-15T20:00:00Z) -> Festival auto-archives as expired
    act(() => {
      env.clock.setNow('2026-06-15T20:00:01.000Z');
    });

    expect(within(checklist).queryByText('Festival Shop Exchange')).not.toBeInTheDocument();
    expect(within(progressSection).getByText('1 / 2')).toBeInTheDocument();
    expect(within(progressSection).getByRole('progressbar', { name: /今日任务进度/ })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );

    // 7. Roll over to next Game Day (2026-06-16 00:00:01 Server Time == 02:00:01Z) -> prior-day completed Boss Hunt Blitz auto-archives
    act(() => {
      env.clock.setNow('2026-06-16T02:00:01.000Z');
    });

    const archiveSection = screen.getByLabelText('已结束与已归档限时任务');
    const archiveToggle = within(archiveSection).getByRole('button', { expanded: false });
    await user.click(archiveToggle);

    expect(within(archiveSection).getByText('Boss Hunt Blitz')).toBeInTheDocument();
    expect(within(archiveSection).getByText('Festival Shop Exchange')).toBeInTheDocument();
    expect(within(archiveSection).getByText('已完成')).toBeInTheDocument();
    expect(within(archiveSection).getByText('已过期')).toBeInTheDocument();

    // Expired task cannot be restored; unexpired completed task CAN be restored
    expect(
      within(archiveSection).getByRole('button', { name: '恢复 Festival Shop Exchange' }),
    ).toBeDisabled();
    const restoreBlitzBtn = within(archiveSection).getByRole('button', {
      name: '恢复 Boss Hunt Blitz',
    });
    expect(restoreBlitzBtn).toBeEnabled();
    await user.click(restoreBlitzBtn);

    // Boss Hunt Blitz returns pinned above Secret Tasks with count reset to 0 / 3; progress is 0 / 2 (0%)
    const afterRestoreItems = within(checklist).getAllByRole('listitem');
    expect(afterRestoreItems).toHaveLength(2);
    expect(within(afterRestoreItems[0]).getByText('Boss Hunt Blitz')).toBeInTheDocument();
    expect(within(afterRestoreItems[0]).getByText('0 / 3')).toBeInTheDocument();
    expect(within(afterRestoreItems[1]).getByText('Secret Tasks')).toBeInTheDocument();
    expect(within(progressSection).getByText('0 / 2')).toBeInTheDocument();

    // Purge archived Festival Shop Exchange cleanly
    await user.click(
      within(archiveSection).getByRole('button', { name: '清理 Festival Shop Exchange' }),
    );
    expect(screen.queryByLabelText('已结束与已归档限时任务')).not.toBeInTheDocument();
    expect(within(checklist).getByText('Secret Tasks')).toBeInTheDocument();
  });
});

describe('Ticket 04 — Category Filter Pills, Drag-and-Drop Reordering & Two-Group Split Preserving Manual Order', () => {
  it('filters active tasks by category pills without altering daily progress, reorders pending tasks via drag-and-drop persisting across reloads, and restores manual order on uncheck', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T10:00:00.000Z',
      localTimeZone: 'Asia/Shanghai',
    });

    const { unmount } = render(<App env={env} />);

    // Add 3 Recurring Tasks in distinct categories + 1 Limited-Time Event Task
    await addQuickDailyTask(user, 'Radar Tasks');

    let dialog = await openCreateRecurringModal(user);
    await user.type(within(dialog).getByLabelText(/任务标题/), 'VIP Store');
    await user.click(within(dialog).getByRole('button', { name: /商店兑换/ }));
    await user.click(within(dialog).getByRole('button', { name: /创建周期任务/ }));

    dialog = await openCreateRecurringModal(user);
    await user.type(within(dialog).getByLabelText(/任务标题/), 'Storm Arena');
    await user.click(within(dialog).getByRole('button', { name: /竞技场/ }));
    await user.click(within(dialog).getByRole('button', { name: /创建周期任务/ }));

    dialog = await openCreateLimitedModal(user);
    await user.type(within(dialog).getByLabelText(/限时任务标题/), 'Event Sprint');
    await user.click(within(dialog).getByRole('button', { name: /创建限时任务/ }));

    const checklist = screen.getByLabelText('每日任务清单');
    const progressSection = screen.getByLabelText('今日进度总览');
    expect(within(progressSection).getByText('0 / 4')).toBeInTheDocument();

    // Filter by '商店兑换' pill -> only VIP Store shown, progress bar still shows 0 / 4
    const filterGroup = screen.getByRole('group', { name: '任务分类筛选' });
    await user.click(within(filterGroup).getByRole('button', { name: /商店兑换/ }));
    expect(within(checklist).getAllByRole('listitem')).toHaveLength(1);
    expect(within(checklist).getByText('VIP Store')).toBeInTheDocument();
    expect(within(checklist).queryByText('Radar Tasks')).not.toBeInTheDocument();
    expect(within(progressSection).getByText('0 / 4')).toBeInTheDocument();

    // Reset filter back to 全部 -> all 4 shown in Pending group (Event Sprint pinned first)
    await user.click(within(filterGroup).getByRole('button', { name: /全部/ }));
    let items = within(checklist).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(within(items[0]).getByText('Event Sprint')).toBeInTheDocument();
    expect(within(items[1]).getByText('Radar Tasks')).toBeInTheDocument();
    expect(within(items[2]).getByText('VIP Store')).toBeInTheDocument();
    expect(within(items[3]).getByText('Storm Arena')).toBeInTheDocument();

    // Drag Storm Arena (items[3]) onto Radar Tasks (items[1]) -> [Event Sprint, Storm Arena, Radar Tasks, VIP Store]
    fireEvent.dragStart(items[3]);
    fireEvent.dragOver(items[1]);
    fireEvent.drop(items[1]);
    fireEvent.dragEnd(items[3]);

    items = within(checklist).getAllByRole('listitem');
    expect(within(items[0]).getByText('Event Sprint')).toBeInTheDocument();
    expect(within(items[1]).getByText('Storm Arena')).toBeInTheDocument();
    expect(within(items[2]).getByText('Radar Tasks')).toBeInTheDocument();
    expect(within(items[3]).getByText('VIP Store')).toBeInTheDocument();

    // Complete Storm Arena -> moves to Completed group below Pending group automatically
    await user.click(screen.getByRole('checkbox', { name: 'Storm Arena' }));
    const pendingList = screen.getByRole('region', { name: '待完成任务' });
    const completedList = screen.getByRole('region', { name: '已完成任务' });
    expect(within(pendingList).getAllByRole('listitem')).toHaveLength(3);
    expect(within(completedList).getByText('Storm Arena')).toBeInTheDocument();

    // Uncheck Storm Arena -> returns to its exact manual order slot ([Event Sprint, Storm Arena, Radar Tasks, VIP Store])!
    await user.click(screen.getByRole('checkbox', { name: 'Storm Arena' }));
    expect(screen.queryByRole('region', { name: '已完成任务' })).not.toBeInTheDocument();
    items = within(checklist).getAllByRole('listitem');
    expect(within(items[0]).getByText('Event Sprint')).toBeInTheDocument();
    expect(within(items[1]).getByText('Storm Arena')).toBeInTheDocument();
    expect(within(items[2]).getByText('Radar Tasks')).toBeInTheDocument();
    expect(within(items[3]).getByText('VIP Store')).toBeInTheDocument();

    // Reload app -> manual order persists cleanly per Profile
    unmount();
    render(<App env={env} />);
    const reloadedItems = within(screen.getByLabelText('每日任务清单')).getAllByRole('listitem');
    expect(within(reloadedItems[0]).getByText('Event Sprint')).toBeInTheDocument();
    expect(within(reloadedItems[1]).getByText('Storm Arena')).toBeInTheDocument();
    expect(within(reloadedItems[2]).getByText('Radar Tasks')).toBeInTheDocument();
    expect(within(reloadedItems[3]).getByText('VIP Store')).toBeInTheDocument();
  });
});

describe('Ticket 04 — Rolling 7-Day Completion History Modal, Streak Summary & Rollover Preservation', () => {
  it('records daily completion snapshots on Game Day rollover without resetting active Limited-Time Event Tasks and displays 7-day mini bar chart in top-bar modal', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T10:00:00.000Z', // Game Day 2026-06-15
      localTimeZone: 'Asia/Shanghai',
    });

    const { unmount } = render(<App env={env} />);

    // History is hidden until top-bar button is clicked
    expect(screen.queryByLabelText('近 7 天完成率历史')).not.toBeInTheDocument();

    // Add 1 daily Recurring Task + 1 multi-day Counter Limited-Time Event Task (5/5, deadline 2026-06-20)
    await addQuickDailyTask(user, 'Daily Routine');

    const dialog = await openCreateLimitedModal(user);
    await user.type(within(dialog).getByLabelText(/限时任务标题/), 'Festival Milestone');
    await user.click(within(dialog).getByRole('button', { name: /Counter Task 计次模式/ }));
    const targetInput = within(dialog).getByLabelText(/目标次数/);
    await user.clear(targetInput);
    await user.type(targetInput, '5');
    const dateInput = within(dialog).getByLabelText(/截止日期/);
    const timeInput = within(dialog).getByLabelText(/截止时间/);
    await user.clear(dateInput);
    await user.type(dateInput, '2026-06-20');
    await user.clear(timeInput);
    await user.type(timeInput, '23:59');
    await user.click(within(dialog).getByRole('button', { name: /创建限时任务/ }));

    // Day 1 (2026-06-15): complete Daily Routine + advance Festival Milestone to 2/5 -> 1 / 2 (50%)
    await user.click(screen.getByRole('checkbox', { name: 'Daily Routine' }));
    await user.click(screen.getByRole('button', { name: '增加 Festival Milestone 计数' }));
    await user.click(screen.getByRole('button', { name: '增加 Festival Milestone 计数' }));
    expect(within(screen.getByLabelText('每日任务清单')).getByText('2 / 5')).toBeInTheDocument();

    // Roll over to Game Day 2026-06-16 (00:00:01 Server Time UTC-2 == 02:00:01Z)
    act(() => {
      env.clock.setNow('2026-06-16T02:00:01.000Z');
    });

    // Recurring task reset; active Limited-Time Event Task counter preserved at 2 / 5!
    expect(screen.getByRole('checkbox', { name: 'Daily Routine' })).not.toBeChecked();
    expect(within(screen.getByLabelText('每日任务清单')).getByText('2 / 5')).toBeInTheDocument();

    // Open 7-day history modal -> 2026-06-15 recorded as 50% (1/2)
    let historyDialog = await openTopModal(user, '近7天完成率');
    expect(
      within(historyDialog).getByLabelText(/2026-06-15.*50%.*1\/2/),
    ).toBeInTheDocument();
    await user.click(within(historyDialog).getByRole('button', { name: '关闭近 7 天完成率' }));

    // Day 2 (2026-06-16): complete both Daily Routine & Festival Milestone (via checkbox!) -> 100% -> 连续达成 1 天
    await user.click(screen.getByRole('checkbox', { name: 'Daily Routine' }));
    await user.click(screen.getByRole('checkbox', { name: 'Festival Milestone' }));
    historyDialog = await openTopModal(user, '近7天完成率');
    expect(within(historyDialog).getByText(/连续达成 1 天/)).toBeInTheDocument();
    await user.click(within(historyDialog).getByRole('button', { name: '关闭近 7 天完成率' }));

    // Roll over to Day 3 (2026-06-17): 2026-06-16 recorded as 100% (2/2); complete Daily Routine -> 连续达成 2 天
    act(() => {
      env.clock.setNow('2026-06-17T02:00:01.000Z');
    });
    await user.click(screen.getByRole('checkbox', { name: 'Daily Routine' }));

    historyDialog = await openTopModal(user, '近7天完成率');
    expect(
      within(historyDialog).getByLabelText(/2026-06-16.*100%.*2\/2/),
    ).toBeInTheDocument();
    expect(within(historyDialog).getByText(/连续达成 2 天/)).toBeInTheDocument();

    // Reload app -> history bars and streak persist when opening top-bar modal
    unmount();
    render(<App env={env} />);
    const reloadedHistory = await openTopModal(user, '近7天完成率');
    expect(within(reloadedHistory).getByText(/连续达成 2 天/)).toBeInTheDocument();
    expect(
      within(reloadedHistory).getByLabelText(/2026-06-15.*50%.*1\/2/),
    ).toBeInTheDocument();
    expect(
      within(reloadedHistory).getByLabelText(/2026-06-16.*100%.*2\/2/),
    ).toBeInTheDocument();
  });
});
