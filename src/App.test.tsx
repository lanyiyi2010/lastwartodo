import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { AVATAR_MAX_BYTES, estimateDataUrlByteSize } from './domain/avatar';
import { STORAGE_KEY } from './domain/store';
import { createTestEnvironment } from './test/environment';
import { addQuickDailyTask, openCreateRecurringModal } from './test/uiHelpers';

describe('App Shell — Dark Tactical Theme, Dual Clock & Custom Reset Offset', () => {
  it('renders Server Time (UTC-2), Local Time, and live Game Day countdown simultaneously', () => {
    // 2026-06-15T01:59:50Z => Server Time (UTC-2) 23:59:50 on 2026-06-14; Local (Asia/Shanghai) 09:59:50
    const env = createTestEnvironment({
      initialNow: '2026-06-15T01:59:50.000Z',
      localTimeZone: 'Asia/Shanghai',
    });

    render(<App env={env} />);

    expect(screen.getByText('Last War Todo')).toBeInTheDocument();
    expect(within(screen.getByLabelText('服务器时间')).getByText('23:59:50')).toBeInTheDocument();
    expect(within(screen.getByLabelText('本地时间')).getByText('09:59:50')).toBeInTheDocument();
    expect(within(screen.getByLabelText('重置倒计时')).getByText('00:00:10')).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByText(/Game Day 2026-06-14/)).toBeInTheDocument();

    // Advance clock by 5 seconds and verify live update
    act(() => {
      env.clock.advanceBy(5_000);
    });

    expect(within(screen.getByLabelText('服务器时间')).getByText('23:59:55')).toBeInTheDocument();
    expect(within(screen.getByLabelText('本地时间')).getByText('09:59:55')).toBeInTheDocument();
    expect(within(screen.getByLabelText('重置倒计时')).getByText('00:00:05')).toBeInTheDocument();
  });

  it('defaults to Dark Tactical theme, switches to Light Mode, and persists theme across reloads', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    const shell = screen.getByTestId('app-shell');
    expect(shell).toHaveAttribute('data-theme', 'dark');

    await user.click(screen.getByRole('button', { name: /切换浅色模式/ }));
    expect(shell).toHaveAttribute('data-theme', 'light');

    // Simulate reload with the same injected storage
    unmount();
    render(<App env={env} />);
    expect(screen.getByTestId('app-shell')).toHaveAttribute('data-theme', 'light');
  });

  it('lets users configure a custom daily reset offset and updates the reset boundary and countdown immediately', async () => {
    const user = userEvent.setup();
    // 2026-06-15T02:25:00Z => Server Time 00:25:00; standard offset 0 -> Game Day 2026-06-15, countdown 23:35:00
    const env = createTestEnvironment({
      initialNow: '2026-06-15T02:25:00.000Z',
      localTimeZone: 'Asia/Shanghai',
    });

    render(<App env={env} />);

    const banner = screen.getByRole('banner');
    const countdownCard = screen.getByLabelText('重置倒计时');
    expect(within(banner).getByText(/Game Day 2026-06-15/)).toBeInTheDocument();
    expect(within(countdownCard).getByText('23:35:00')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /设置/ }));
    const offsetInput = screen.getByLabelText(/自定义每日重置偏移/);
    await user.clear(offsetInput);
    await user.type(offsetInput, '60');

    // With +60 min offset (reset at 01:00 Server Time), 00:25 Server Time is still 2026-06-14 with 00:35:00 left
    expect(within(banner).getByText(/Game Day 2026-06-14/)).toBeInTheDocument();
    expect(within(countdownCard).getByText('00:35:00')).toBeInTheDocument();
    expect(within(countdownCard).getByText(/01:00 服/)).toBeInTheDocument();

    // Users can also type a negative reset offset (-60 min -> reset at 23:00 Server Time)
    await user.clear(offsetInput);
    await user.type(offsetInput, '-60');
    expect(within(banner).getByText(/Game Day 2026-06-15/)).toBeInTheDocument();
    expect(within(countdownCard).getByText('22:35:00')).toBeInTheDocument();
    expect(within(countdownCard).getByText(/23:00 服/)).toBeInTheDocument();
  });
});

describe('Daily Checklist — CRUD, Equal-Weight Progress Bar, Persistence & UTC-2 Rollover', () => {
  it('adds daily Recurring Tasks, updates equal-weight progress bar on checkoff, and persists across reloads', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    const progressBar = screen.getByRole('progressbar', { name: /今日任务进度/ });
    expect(progressBar).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByText('0 / 0')).toBeInTheDocument();

    // Add two daily Recurring Tasks via top-bar Add Task modal
    await addQuickDailyTask(user, 'Secret Tasks', '优先刷金');
    await addQuickDailyTask(user, 'Truck Dispatch');

    expect(screen.getByText('0 / 2')).toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();

    // Check off first task -> moves to Completed group with vivid emerald styling & 50% (1 / 2)
    await user.click(screen.getByRole('checkbox', { name: /Secret Tasks/ }));
    expect(screen.getByRole('progressbar', { name: /今日任务进度/ })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();

    const pendingGroup = screen.getByRole('region', { name: '待完成任务' });
    const completedGroup = screen.getByRole('region', { name: '已完成任务' });
    expect(within(pendingGroup).getByText('Truck Dispatch')).toBeInTheDocument();
    expect(within(completedGroup).getByText('Secret Tasks')).toBeInTheDocument();
    const completedItem = within(completedGroup).getByRole('listitem');
    expect(completedItem).toHaveAttribute('data-task-completed', 'true');
    expect(completedItem.className).toMatch(/emerald/);

    // Simulate reload with the same injected storage
    unmount();
    render(<App env={env} />);

    expect(screen.getByRole('checkbox', { name: /Secret Tasks/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Truck Dispatch/ })).not.toBeChecked();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('优先刷金')).toBeInTheDocument();
  });

  it('edits and deletes daily Recurring Tasks and recalculates progress immediately', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    render(<App env={env} />);

    await addQuickDailyTask(user, 'Radar Tasks');
    await addQuickDailyTask(user, 'Code Boss');

    await user.click(screen.getByRole('checkbox', { name: /Radar Tasks/ }));
    expect(screen.getByText('1 / 2')).toBeInTheDocument();

    // Edit "Radar Tasks" -> "Radar Tasks (满存)"
    await user.click(screen.getByRole('button', { name: /编辑 Radar Tasks/ }));
    const editTitleInput = screen.getByLabelText(/编辑任务标题/);
    await user.clear(editTitleInput);
    await user.type(editTitleInput, 'Radar Tasks (满存)');
    const editNotesInput = screen.getByLabelText(/编辑任务备注/);
    await user.type(editNotesInput, '留给 VS 日');
    await user.click(screen.getByRole('button', { name: /保存修改/ }));

    expect(screen.getByText('Radar Tasks (满存)')).toBeInTheDocument();
    expect(screen.getByText('留给 VS 日')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Radar Tasks \(满存\)/ })).toBeChecked();

    // Delete "Code Boss" -> remaining 1 task is checked -> 100% (1 / 1) and all-done banner shown
    await user.click(screen.getByRole('button', { name: /删除 Code Boss/ }));
    expect(screen.queryByText('Code Boss')).not.toBeInTheDocument();
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText('今日任务已全部完成')).toBeInTheDocument();
  });

  it('automatically transitions to the new Game Day and resets daily completion when clock crosses 00:00 Server Time (UTC-2)', async () => {
    const user = userEvent.setup();
    // 2026-06-15T01:59:55Z => 23:59:55 Server Time (Game Day 2026-06-14), 5 seconds before reset
    const env = createTestEnvironment({
      initialNow: '2026-06-15T01:59:55.000Z',
    });

    const { unmount } = render(<App env={env} />);

    await addQuickDailyTask(user, 'Alliance Tech Donation');
    await user.click(screen.getByRole('checkbox', { name: /Alliance Tech Donation/ }));

    expect(within(screen.getByRole('banner')).getByText(/Game Day 2026-06-14/)).toBeInTheDocument();
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();

    // Advance injected clock 5 seconds across 00:00 Server Time (02:00:00 UTC)
    act(() => {
      env.clock.advanceBy(5_000);
    });

    expect(within(screen.getByRole('banner')).getByText(/Game Day 2026-06-15/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Alliance Tech Donation/ })).not.toBeChecked();
    expect(screen.getByText('0 / 1')).toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();

    // Confirm reset state was persisted to storage
    unmount();
    render(<App env={env} />);
    expect(screen.getByRole('checkbox', { name: /Alliance Tech Donation/ })).not.toBeChecked();
    expect(screen.getByText('0 / 1')).toBeInTheDocument();
  });
});

describe('Multi-Profile Switching & Per-Profile Workspace Isolation', () => {
  it('creates Profiles with preset icon, external image URL, and compressed local upload, and persists across reloads', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    // 1. Create a Profile with a preset tactical icon & home Server
    await user.click(screen.getByRole('button', { name: '新建 Profile' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Profile 名称/), '坦克农田');
    await user.type(within(dialog).getByLabelText(/所在 Server 编号/), '108');
    await user.click(within(dialog).getByRole('button', { name: '装甲坦克师' }));
    await user.click(within(dialog).getByRole('button', { name: '创建并切换' }));

    const activeCapsule = screen.getByTestId('active-profile-capsule');
    expect(within(activeCapsule).getByText('坦克农田')).toBeInTheDocument();
    expect(within(activeCapsule).getByText('State#108')).toBeInTheDocument();

    // 2. Create a Profile with an external image URL
    await user.click(screen.getByRole('button', { name: '新建 Profile' }));
    const urlDialog = screen.getByRole('dialog');
    await user.type(within(urlDialog).getByLabelText(/Profile 名称/), '空军突击');
    await user.type(within(urlDialog).getByLabelText(/所在 Server 编号/), '212');
    await user.click(within(urlDialog).getByRole('tab', { name: /图片 URL/ }));
    await user.type(
      within(urlDialog).getByLabelText(/头像图片 URL/),
      'https://cdn.example.com/air-squad.png',
    );
    await user.click(within(urlDialog).getByRole('button', { name: '创建并切换' }));

    const urlCapsule = screen.getByTestId('active-profile-capsule');
    expect(within(urlCapsule).getByText('空军突击')).toBeInTheDocument();
    expect(within(urlCapsule).getByAltText('空军突击 头像')).toHaveAttribute(
      'src',
      'https://cdn.example.com/air-squad.png',
    );

    // 3. Create a Profile with a large local image file compressed client-side
    await user.click(screen.getByRole('button', { name: '新建 Profile' }));
    const uploadDialog = screen.getByRole('dialog');
    await user.type(within(uploadDialog).getByLabelText(/Profile 名称/), '导弹主力');
    await user.type(within(uploadDialog).getByLabelText(/所在 Server 编号/), '105');
    await user.click(within(uploadDialog).getByRole('tab', { name: /本地上传/ }));

    const largePhotoBytes = new Uint8Array(250_000); // 250 KB raw file
    const photoFile = new File([largePhotoBytes], 'commander-photo.png', {
      type: 'image/png',
    });
    const fileInput = within(uploadDialog).getByLabelText(/点击选择本地图片上传/);
    await user.upload(fileInput, photoFile);

    expect(await within(uploadDialog).findByText(/已压缩为 128×96 缩略图/)).toBeInTheDocument();
    await user.click(within(uploadDialog).getByRole('button', { name: '创建并切换' }));

    const uploadCapsule = screen.getByTestId('active-profile-capsule');
    expect(within(uploadCapsule).getByText('导弹主力')).toBeInTheDocument();
    expect(within(uploadCapsule).getByText('State#105')).toBeInTheDocument();
    const uploadedImg = within(uploadCapsule).getByAltText('导弹主力 头像');
    const uploadedSrc = uploadedImg.getAttribute('src') ?? '';
    expect(uploadedSrc.startsWith('data:image/')).toBe(true);
    expect(estimateDataUrlByteSize(uploadedSrc)).toBeLessThanOrEqual(AVATAR_MAX_BYTES);

    // Verify persistence across reload and compact stored payload
    const storedJson = env.storage.getItem(STORAGE_KEY) ?? '';
    expect(storedJson.length).toBeGreaterThan(0);

    unmount();
    render(<App env={env} />);

    const reloadedCapsule = screen.getByTestId('active-profile-capsule');
    expect(within(reloadedCapsule).getByText('导弹主力')).toBeInTheDocument();
    expect(within(reloadedCapsule).getByText('State#105')).toBeInTheDocument();
    expect(within(reloadedCapsule).getByAltText('导弹主力 头像')).toHaveAttribute(
      'src',
      uploadedSrc,
    );
  });

  it('switches Profiles in one click from the header and keeps tasks, progress bar, and workspace preferences completely isolated', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    render(<App env={env} />);

    // Populate Main Profile with 2 tasks, complete 1st -> automatically separated into Pending & Completed groups
    await addQuickDailyTask(user, 'Secret Tasks');
    await addQuickDailyTask(user, 'Radar Tasks');
    await user.click(screen.getByRole('checkbox', { name: 'Secret Tasks' }));

    // Completed task ("Secret Tasks") is in Completed group below Pending group ("Radar Tasks")
    const mainListItems = within(screen.getByLabelText('每日任务清单')).getAllByRole('listitem');
    expect(within(mainListItems[0]).getByText('Radar Tasks')).toBeInTheDocument();
    expect(within(mainListItems[1]).getByText('Secret Tasks')).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();

    // Create a second Profile ("二服小号")
    await user.click(screen.getByRole('button', { name: '新建 Profile' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Profile 名称/), '二服小号');
    await user.type(within(dialog).getByLabelText(/所在 Server 编号/), '205');
    await user.click(within(dialog).getByRole('button', { name: '创建并切换' }));

    // Alt Profile starts completely clean (zero tasks, 0%)
    expect(screen.queryByText('Secret Tasks')).not.toBeInTheDocument();
    expect(screen.queryByText('Radar Tasks')).not.toBeInTheDocument();
    expect(screen.getByText('0 / 0')).toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();

    // Add and complete a distinct task on Alt Profile -> 100% (1 / 1)
    await addQuickDailyTask(user, 'Truck Dispatch');
    await user.click(screen.getByRole('checkbox', { name: 'Truck Dispatch' }));
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();

    // Switch back in ONE click via header capsule
    await user.click(screen.getByRole('button', { name: '切换到 Profile 主号指挥官' }));

    // Main Profile workspace immediately restored with zero leakage from Alt Profile
    expect(within(screen.getByTestId('active-profile-capsule')).getByText('主号指挥官')).toBeInTheDocument();
    expect(screen.queryByText('Truck Dispatch')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Secret Tasks' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Radar Tasks' })).not.toBeChecked();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();

    // One-click switch back to Alt Profile restores 100% progress & isolated task
    await user.click(screen.getByRole('button', { name: '切换到 Profile 二服小号' }));
    expect(within(screen.getByTestId('active-profile-capsule')).getByText('二服小号')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Truck Dispatch' })).toBeChecked();
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('edits an existing Profile name, home Server, and avatar and persists updates across reloads', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    // Open Manage Profiles modal and edit the default Profile
    await user.click(screen.getByRole('button', { name: '管理 Profiles' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '编辑 Profile 主号指挥官' }));

    const nameInput = within(dialog).getByLabelText(/Profile 名称/);
    await user.clear(nameInput);
    await user.type(nameInput, '105服盟主');

    const serverInput = within(dialog).getByLabelText(/所在 Server 编号/);
    await user.type(serverInput, '105');
    await user.click(within(dialog).getByRole('button', { name: '盟主统帅' }));
    await user.click(within(dialog).getByRole('button', { name: '保存 Profile' }));
    await user.click(within(dialog).getByRole('button', { name: '关闭 Profile 管理' }));

    const capsule = screen.getByTestId('active-profile-capsule');
    expect(within(capsule).getByText('105服盟主')).toBeInTheDocument();
    expect(within(capsule).getByText('State#105')).toBeInTheDocument();

    // Reload and verify persistence
    unmount();
    render(<App env={env} />);

    const reloadedCapsule = screen.getByTestId('active-profile-capsule');
    expect(within(reloadedCapsule).getByText('105服盟主')).toBeInTheDocument();
    expect(within(reloadedCapsule).getByText('State#105')).toBeInTheDocument();
    expect(reloadedCapsule.querySelector('[data-preset-id="crown"]')).not.toBeNull();
  });

  it('guards Profile deletion with explicit confirmation, falls back gracefully when deleting active Profile, and blocks deleting the last Profile', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    render(<App env={env} />);

    // With only 1 Profile remaining, delete button is disabled and guidance is shown
    await user.click(screen.getByRole('button', { name: '管理 Profiles' }));
    const initialDialog = screen.getByRole('dialog');
    expect(
      within(initialDialog).getByRole('button', { name: '删除 Profile 主号指挥官' }),
    ).toBeDisabled();
    expect(within(initialDialog).getByText(/系统至少需要保留 1 个 Profile/)).toBeInTheDocument();

    // Create a second Profile from inside the management modal
    await user.click(within(initialDialog).getByRole('button', { name: '新建 Profile' }));
    await user.type(within(initialDialog).getByLabelText(/Profile 名称/), '退役小号');
    await user.type(within(initialDialog).getByLabelText(/所在 Server 编号/), '119');
    await user.click(within(initialDialog).getByRole('button', { name: '创建并切换' }));

    // Add a task on the newly active "退役小号"
    await addQuickDailyTask(user, 'Doom Walker');
    expect(within(screen.getByTestId('active-profile-capsule')).getByText('退役小号')).toBeInTheDocument();

    // Open Manage Profiles and attempt deleting active Profile -> cancel first
    await user.click(screen.getByRole('button', { name: '管理 Profiles' }));
    const manageDialog = screen.getByRole('dialog');
    await user.click(within(manageDialog).getByRole('button', { name: '删除 Profile 退役小号' }));

    expect(within(manageDialog).getByText(/确认删除 Profile「退役小号」？/)).toBeInTheDocument();
    await user.click(within(manageDialog).getByRole('button', { name: '取消删除' }));
    expect(within(manageDialog).queryByText(/确认删除 Profile/)).not.toBeInTheDocument();
    expect(within(manageDialog).getByText('退役小号')).toBeInTheDocument();

    // Now delete and explicitly confirm
    await user.click(within(manageDialog).getByRole('button', { name: '删除 Profile 退役小号' }));
    await user.click(within(manageDialog).getByRole('button', { name: '确认删除' }));

    expect(within(manageDialog).queryByText('退役小号')).not.toBeInTheDocument();
    expect(
      within(manageDialog).getByRole('button', { name: '删除 Profile 主号指挥官' }),
    ).toBeDisabled();

    await user.click(within(manageDialog).getByRole('button', { name: '关闭 Profile 管理' }));

    // Active Profile fell back gracefully to 主号指挥官 with its own isolated empty checklist
    expect(within(screen.getByTestId('active-profile-capsule')).getByText('主号指挥官')).toBeInTheDocument();
    expect(screen.queryByText('Doom Walker')).not.toBeInTheDocument();
  });
});

describe('Advanced Recurrence, Counter Tasks, Time Windows, Per-Profile Pause & Custom Icons', () => {
  it('supports Counter Tasks with -1, +1, one-click Complete All, progress bar completion, persistence, and UTC-2 rollover reset', async () => {
    const user = userEvent.setup();
    // 2026-06-15T01:59:50Z => 23:59:50 Server Time (Game Day 2026-06-14)
    const env = createTestEnvironment({
      initialNow: '2026-06-15T01:59:50.000Z',
    });

    const { unmount } = render(<App env={env} />);

    // Open advanced task creation modal to create a Counter Task ("Secret Tasks", target 5/5)
    const dialog = await openCreateRecurringModal(user);
    await user.type(within(dialog).getByLabelText(/任务标题/), 'Secret Tasks');
    await user.click(within(dialog).getByRole('button', { name: /Counter Task 计次模式/ }));
    const targetInput = within(dialog).getByLabelText(/目标次数/);
    await user.clear(targetInput);
    await user.type(targetInput, '5');
    await user.click(within(dialog).getByRole('button', { name: '创建周期任务' }));

    const checklist = screen.getByLabelText('每日任务清单');
    expect(within(checklist).getByText('Secret Tasks')).toBeInTheDocument();
    expect(within(checklist).getByText('0 / 5')).toBeInTheDocument();
    expect(screen.getByText('0 / 1')).toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();
    // Counter Task uses unified left-aligned checkbox instead of old "一键完成" button
    expect(screen.queryByRole('button', { name: '一键完成 Secret Tasks' })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Secret Tasks' })).not.toBeChecked();

    // Increment twice (+1, +1 -> 2/5), decrement once (-1 -> 1/5) -> still incomplete in progress bar
    const incBtn = screen.getByRole('button', { name: '增加 Secret Tasks 计数' });
    const decBtn = screen.getByRole('button', { name: '减少 Secret Tasks 计数' });
    await user.click(incBtn);
    await user.click(incBtn);
    expect(within(checklist).getByText('2 / 5')).toBeInTheDocument();
    await user.click(decBtn);
    expect(within(checklist).getByText('1 / 5')).toBeInTheDocument();
    expect(screen.getByText('0 / 1')).toBeInTheDocument();

    // Click left-aligned checkbox -> immediately 5/5, checked, moves into Completed group, 100% (1 / 1)
    await user.click(screen.getByRole('checkbox', { name: 'Secret Tasks' }));
    expect(within(checklist).getByText('5 / 5')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Secret Tasks' })).toBeChecked();
    expect(
      within(screen.getByRole('region', { name: '已完成任务' })).getByText('Secret Tasks'),
    ).toBeInTheDocument();
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();

    // Unchecking resets counter to 0/5 and returns task to Pending group; re-check to verify persistence
    await user.click(screen.getByRole('checkbox', { name: 'Secret Tasks' }));
    expect(within(checklist).getByText('0 / 5')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: '待完成任务' })).getByText('Secret Tasks'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Secret Tasks' }));
    expect(within(checklist).getByText('5 / 5')).toBeInTheDocument();

    // Persist across reload
    unmount();
    render(<App env={env} />);
    expect(screen.getByText('5 / 5')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();

    // Advance injected Clock past 00:00 Server Time (UTC-2) -> counter resets to 0 / 5
    act(() => {
      env.clock.advanceBy(15_000);
    });
    expect(screen.getByText('0 / 5')).toBeInTheDocument();
    expect(screen.getByText('0 / 1')).toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();
  });

  it('toggles per-Profile pause on Recurring Tasks, excluding paused tasks (e.g. 3v3 Brawl) from active checklist and progress bar without affecting other Profiles', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    render(<App env={env} />);

    // Add two tasks on Main Profile: Secret Tasks (completed) + 3v3 Brawl (incomplete)
    await addQuickDailyTask(user, 'Secret Tasks');
    await addQuickDailyTask(user, '3v3 Brawl');
    await user.click(screen.getByRole('checkbox', { name: 'Secret Tasks' }));

    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();

    // Pause 3v3 Brawl on Main Profile -> excluded from active checklist & progress bar becomes 1 / 1 (100%)
    await user.click(screen.getByRole('button', { name: '暂停 3v3 Brawl' }));

    const activeChecklist = screen.getByLabelText('每日任务清单');
    expect(within(activeChecklist).queryByText('3v3 Brawl')).not.toBeInTheDocument();
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();

    // Paused section shows 3v3 Brawl with one-click enable button
    const pausedSection = screen.getByLabelText('已暂停任务');
    expect(within(pausedSection).getByText('3v3 Brawl')).toBeInTheDocument();

    // Create Alt Profile with its own active 3v3 Brawl -> Main Profile's pause does not affect Alt Profile
    await user.click(screen.getByRole('button', { name: '新建 Profile' }));
    const profileDialog = screen.getByRole('dialog');
    await user.type(within(profileDialog).getByLabelText(/Profile 名称/), '竞技小号');
    await user.click(within(profileDialog).getByRole('button', { name: '创建并切换' }));

    await addQuickDailyTask(user, '3v3 Brawl');
    expect(within(screen.getByLabelText('每日任务清单')).getByText('3v3 Brawl')).toBeInTheDocument();
    expect(screen.queryByLabelText('已暂停任务')).not.toBeInTheDocument();

    // Switch back to Main Profile and toggle 3v3 Brawl back on in one click
    await user.click(screen.getByRole('button', { name: '切换到 Profile 主号指挥官' }));
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '启用 3v3 Brawl' }));

    expect(within(screen.getByLabelText('每日任务清单')).getByText('3v3 Brawl')).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
  });

  it('displays dual-timezone daily time windows with live status transitions and keeps upcoming tasks in today progress denominator', async () => {
    const user = userEvent.setup();
    // 2026-06-15T13:00:00Z => 11:00 Server Time (UTC-2), 21:00 Asia/Shanghai
    const env = createTestEnvironment({
      initialNow: '2026-06-15T13:00:00.000Z',
      localTimeZone: 'Asia/Shanghai',
    });

    render(<App env={env} />);

    const dialog = await openCreateRecurringModal(user);
    await user.type(within(dialog).getByLabelText(/任务标题/), 'Marshall Guard');
    await user.click(within(dialog).getByLabelText(/启用每日时段窗口/));
    const startInput = within(dialog).getByLabelText(/开始时间（服务器）/);
    const endInput = within(dialog).getByLabelText(/结束时间（服务器）/);
    await user.clear(startInput);
    await user.type(startInput, '12:00');
    await user.clear(endInput);
    await user.type(endInput, '14:00');
    await user.click(within(dialog).getByRole('button', { name: '创建周期任务' }));

    // 11:00 Server Time -> upcoming, still counted in denominator (0 / 1), dual time labels shown
    expect(screen.getByText('0 / 1')).toBeInTheDocument();
    expect(screen.getByText('未开始')).toBeInTheDocument();
    expect(screen.getByText('12:00–14:00 服')).toBeInTheDocument();
    expect(screen.getByText('22:00–00:00(+1天) 本地')).toBeInTheDocument();

    // Advance to 12:30 Server Time (14:30Z) -> active
    act(() => {
      env.clock.setNow('2026-06-15T14:30:00.000Z');
    });
    expect(screen.getByText('进行中')).toBeInTheDocument();

    // Advance to 13:45 Server Time (15:45Z) -> closing_soon (15m left)
    act(() => {
      env.clock.setNow('2026-06-15T15:45:00.000Z');
    });
    expect(screen.getByText('即将截止')).toBeInTheDocument();

    // Advance to 14:00 Server Time (16:00Z) -> ended
    act(() => {
      env.clock.setNow('2026-06-15T16:00:00.000Z');
    });
    expect(screen.getByText('时段已过')).toBeInTheDocument();
  });

  it('calibrates global N-week cycle anchor in Settings, filters by effective date range, and renders bespoke SVG badges and compressed task thumbnails', async () => {
    const user = userEvent.setup();
    // Monday 2026-06-15T05:00:00Z => Game Day 2026-06-15
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    // 1. Create Storm Arena (Week 1 of 3-week cycle) with Arena tactical SVG badge
    const arenaDialog = await openCreateRecurringModal(user);
    await user.type(within(arenaDialog).getByLabelText(/任务标题/), 'Storm Arena');
    await user.click(within(arenaDialog).getByRole('button', { name: '竞技场' }));
    await user.selectOptions(
      within(arenaDialog).getByLabelText(/循环规则/),
      'weekOfCycle',
    );
    await user.click(within(arenaDialog).getByRole('button', { name: 'Arena 竞技盾剑' }));
    await user.click(within(arenaDialog).getByRole('button', { name: '创建周期任务' }));

    // 2. Create a daily task with compressed local thumbnail upload & effective date range including today
    const uploadDialog = await openCreateRecurringModal(user);
    await user.type(within(uploadDialog).getByLabelText(/任务标题/), 'Season Expedition');
    await user.click(within(uploadDialog).getByLabelText(/启用生效日期区间/));
    await user.type(within(uploadDialog).getByLabelText(/生效开始日期/), '2026-06-10');
    await user.type(within(uploadDialog).getByLabelText(/生效结束日期/), '2026-06-20');
    await user.click(within(uploadDialog).getByRole('tab', { name: /本地上传/ }));

    const rawBytes = new Uint8Array(120_000);
    const taskImgFile = new File([rawBytes], 'expedition.png', { type: 'image/png' });
    await user.upload(
      within(uploadDialog).getByLabelText(/点击选择任务图片上传/),
      taskImgFile,
    );
    expect(await within(uploadDialog).findByText(/已压缩为 128×96 缩略图/)).toBeInTheDocument();
    await user.click(within(uploadDialog).getByRole('button', { name: '创建周期任务' }));

    // Calibrate global anchor week to Week 1 -> Storm Arena is active today alongside Season Expedition (0 / 2)
    await user.click(screen.getByRole('button', { name: /打开设置/ }));
    const settingsDialog = screen.getByRole('dialog');
    await user.click(
      within(settingsDialog).getByRole('button', { name: /本周设为第 1 周/ }),
    );
    await user.click(within(settingsDialog).getByRole('button', { name: '完成' }));

    const activeChecklist = screen.getByLabelText('每日任务清单');
    expect(within(activeChecklist).getByText('Storm Arena')).toBeInTheDocument();
    expect(within(activeChecklist).getByText('Season Expedition')).toBeInTheDocument();
    expect(activeChecklist.querySelector('[data-badge-id="arena"]')).not.toBeNull();
    expect(within(activeChecklist).getByAltText('Season Expedition 图标')).toBeInTheDocument();
    expect(screen.getByText('0 / 2')).toBeInTheDocument();

    // Switch global anchor week so today is Week 2 -> Storm Arena moves out of today's checklist into unscheduled section
    await user.click(screen.getByRole('button', { name: /打开设置/ }));
    const settingsDialog2 = screen.getByRole('dialog');
    await user.click(
      within(settingsDialog2).getByRole('button', { name: /本周设为第 2 周/ }),
    );
    await user.click(within(settingsDialog2).getByRole('button', { name: '完成' }));

    expect(within(screen.getByLabelText('每日任务清单')).queryByText('Storm Arena')).not.toBeInTheDocument();
    expect(screen.getByText('0 / 1')).toBeInTheDocument();
    expect(screen.getByLabelText('非今日排期任务')).toBeInTheDocument();

    // Advance clock past effectiveRange.endGameDay (2026-06-21) -> Season Expedition also leaves today's checklist
    act(() => {
      env.clock.setNow('2026-06-21T05:00:00.000Z');
    });
    expect(within(screen.getByLabelText('每日任务清单')).queryByText('Season Expedition')).not.toBeInTheDocument();
    expect(screen.getByText('0 / 0')).toBeInTheDocument();

    // Verify anchor & task thumbnail persist across reload
    unmount();
    act(() => {
      env.clock.setNow('2026-06-15T05:00:00.000Z');
    });
    render(<App env={env} />);
    expect(within(screen.getByLabelText('每日任务清单')).getByAltText('Season Expedition 图标')).toBeInTheDocument();
    expect(within(screen.getByLabelText('每日任务清单')).queryByText('Storm Arena')).not.toBeInTheDocument();
  });
});
