import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { createTestEnvironment } from './test/environment';
import {
  addQuickDailyTask,
  openCreateLimitedModal,
  openCreateRecurringModal,
  openTaskPoolManagerFromHeader,
  openTemplateImportFromHeader,
  openTopModal,
} from './test/uiHelpers';

describe('Ticket 05 — Built-in Last War Preset Templates, Custom Templates & Shared Task Pool', () => {
  it('offers built-in Last War preset picker on first launch and anytime from a Profile with exact Daily/Periodic roster, exclusions, group & item toggles, and independent imported tasks', async () => {
    const user = userEvent.setup();
    // Monday 2026-01-05T05:00:00Z => Game Day 2026-01-05 (Week 1 Mon, anchor 2026-01-05)
    const env = createTestEnvironment({
      initialNow: '2026-01-05T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    // First-launch empty Profile shows non-blocking onboarding CTA to open preset picker
    const onboardingBtn = screen.getByRole('button', { name: /导入 Last War 预设模板/ });
    await user.click(onboardingBtn);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/每日必做 \(Daily\)/)).toBeInTheDocument();
    expect(within(dialog).getByText(/周期 \/ 周常 \/ 月常 \(Periodic\)/)).toBeInTheDocument();

    // Verify key curated items are visible and excluded items are absent
    expect(within(dialog).getByLabelText('Secret Tasks')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Plunder Secret Tasks')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('2x Free Stamina')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('VS Daily Theme')).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Marshall's Guard")).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Zombie Invasion')).toBeInTheDocument();
    expect(within(dialog).getByLabelText("General's Trial")).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Rampage Bosses')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Doomsday')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Storm Arena')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('3v3 Brawl')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Honor Store')).toBeInTheDocument();

    expect(within(dialog).queryByText(/Free Recruit/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Alliance Help/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Desert Storm/i)).not.toBeInTheDocument();

    // Clear all, then select specific items across Daily & Periodic groups
    await user.click(within(dialog).getByRole('button', { name: '清空选择' }));
    await user.click(within(dialog).getByLabelText('Secret Tasks'));
    await user.click(within(dialog).getByLabelText('2x Free Stamina'));
    await user.click(within(dialog).getByLabelText('VS Daily Theme'));
    await user.click(within(dialog).getByLabelText('Storm Arena'));
    await user.click(within(dialog).getByLabelText('Honor Store'));

    await user.click(within(dialog).getByRole('button', { name: /导入选中任务 \(5\)/ }));

    // Modal closes and imported tasks appear with accurate Counter targets & scheduling
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const checklist = screen.getByLabelText('每日任务清单');
    expect(within(checklist).getByText('Secret Tasks')).toBeInTheDocument();
    expect(within(checklist).getByText('0 / 5')).toBeInTheDocument();
    expect(within(checklist).getByText('2x Free Stamina')).toBeInTheDocument();
    expect(within(checklist).getByText('0 / 2')).toBeInTheDocument();
    expect(within(checklist).getByText('VS Daily Theme')).toBeInTheDocument();
    expect(within(checklist).getByText('Storm Arena')).toBeInTheDocument();
    // Honor Store is lastDayOfMonth -> not scheduled on Jan 5 -> in unscheduled section
    expect(within(checklist).queryByText('Honor Store')).not.toBeInTheDocument();
    expect(screen.getByLabelText('非今日排期任务')).toBeInTheDocument();
    expect(screen.getByText('0 / 4')).toBeInTheDocument();

    // Can also reopen Template picker anytime via top-bar Add Task modal, and group toggle works
    const dialog2 = await openTemplateImportFromHeader(user);
    await user.click(within(dialog2).getByRole('button', { name: '清空选择' }));
    await user.click(within(dialog2).getByLabelText('全选 周期 / 周常 / 月常 (Periodic)'));
    expect(within(dialog2).getByRole('button', { name: /导入选中任务 \(11\)/ })).toBeEnabled();
    await user.click(within(dialog2).getByRole('button', { name: '关闭模板导入' }));

    // Persists across reload
    unmount();
    render(<App env={env} />);
    expect(within(screen.getByLabelText('每日任务清单')).getByText('Secret Tasks')).toBeInTheDocument();
    expect(within(screen.getByLabelText('每日任务清单')).getByText('0 / 5')).toBeInTheDocument();
  });

  it('saves any Profile tasks as a named Custom Template, selectively imports into another Profile as independent copies, and deletes templates cleanly', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    // Populate Main Profile with 2 tasks
    const taskDialog = await openCreateRecurringModal(user);
    await user.type(within(taskDialog).getByLabelText(/任务标题/), 'Secret Tasks');
    await user.click(within(taskDialog).getByRole('button', { name: /Counter Task 计次模式/ }));
    await user.click(within(taskDialog).getByRole('button', { name: '创建周期任务' }));

    await addQuickDailyTask(user, 'Radar Tasks');

    // Open Template Hub -> Custom Templates tab -> Save current Profile as custom template
    const hubDialog = await openTemplateImportFromHeader(user);
    await user.click(within(hubDialog).getByRole('tab', { name: /自定义模板/ }));
    await user.type(within(hubDialog).getByLabelText(/自定义模板名称/), '我的主力配置');
    await user.type(within(hubDialog).getByLabelText(/模板说明/), '高活跃主力号标准日常');
    await user.click(within(hubDialog).getByRole('button', { name: /保存当前 Profile 为模板/ }));

    expect(within(hubDialog).getByText('我的主力配置')).toBeInTheDocument();
    expect(within(hubDialog).getByText('高活跃主力号标准日常')).toBeInTheDocument();
    await user.click(within(hubDialog).getByRole('button', { name: '关闭模板导入' }));

    // Create a second Profile ("小号二队")
    await user.click(screen.getByRole('button', { name: '新建 Profile' }));
    const profileDialog = screen.getByRole('dialog');
    await user.type(within(profileDialog).getByLabelText(/Profile 名称/), '小号二队');
    await user.click(within(profileDialog).getByRole('button', { name: '创建并切换' }));

    // Open Custom Templates on Alt Profile -> uncheck Radar Tasks -> selectively import only Secret Tasks
    const altHub = await openTemplateImportFromHeader(user);
    await user.click(within(altHub).getByRole('tab', { name: /自定义模板/ }));

    const tplCard = within(altHub).getByTestId('custom-template-card-我的主力配置');
    await user.click(within(tplCard).getByLabelText('Radar Tasks'));
    await user.click(within(tplCard).getByRole('button', { name: /导入所选 \(1\)/ }));

    // Alt Profile has ONLY Secret Tasks (independent copy with 5/5 counter)
    const altChecklist = screen.getByLabelText('每日任务清单');
    expect(within(altChecklist).getByText('Secret Tasks')).toBeInTheDocument();
    expect(within(altChecklist).getByText('0 / 5')).toBeInTheDocument();
    expect(within(altChecklist).queryByText('Radar Tasks')).not.toBeInTheDocument();

    // Delete custom template and confirm imported task remains & persists
    const altHub2 = await openTemplateImportFromHeader(user);
    await user.click(within(altHub2).getByRole('tab', { name: /自定义模板/ }));
    await user.click(within(altHub2).getByRole('button', { name: '删除自定义模板 我的主力配置' }));
    expect(within(altHub2).queryByText('我的主力配置')).not.toBeInTheDocument();
    await user.click(within(altHub2).getByRole('button', { name: '关闭模板导入' }));

    unmount();
    render(<App env={env} />);
    expect(within(screen.getByLabelText('每日任务清单')).getByText('Secret Tasks')).toBeInTheDocument();
  });

  it('automatically captures new Recurring and Limited-Time tasks into shared Task Pool (with opt-out), enables cross-Profile search & import, and guarantees strict isolation on edit/delete', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    render(<App env={env} />);

    // 1. Create a Recurring Task via modal (capture checkbox is ON by default)
    const recurringDialog = await openCreateRecurringModal(user);
    expect(
      within(recurringDialog).getByLabelText(/同时收录到共享 Task Pool/),
    ).toBeChecked();
    await user.type(within(recurringDialog).getByLabelText(/任务标题/), 'Alloy Mine Rally');
    await user.type(within(recurringDialog).getByLabelText(/任务备注/), '每日三次联盟矿车');
    await user.click(within(recurringDialog).getByRole('button', { name: /Counter Task 计次模式/ }));
    const targetInput = within(recurringDialog).getByLabelText(/目标次数/);
    await user.clear(targetInput);
    await user.type(targetInput, '3');
    await user.click(within(recurringDialog).getByRole('button', { name: '创建周期任务' }));

    // 2. Create a Limited-Time Event Task via modal (capture checkbox ON by default)
    const limitedDialog = await openCreateLimitedModal(user);
    expect(
      within(limitedDialog).getByLabelText(/同时收录到共享 Task Pool/),
    ).toBeChecked();
    await user.type(within(limitedDialog).getByLabelText(/限时任务标题/), '国庆限购商店');
    await user.type(within(limitedDialog).getByLabelText(/任务备注/), '优先换金碎');
    await user.click(within(limitedDialog).getByRole('button', { name: '创建限时任务' }));

    // 3. Create an opted-out Recurring Task (uncheck capture checkbox) -> should NOT enter Task Pool
    const optOutDialog = await openCreateRecurringModal(user);
    await user.type(within(optOutDialog).getByLabelText(/任务标题/), '主号私密备忘');
    await user.click(within(optOutDialog).getByLabelText(/同时收录到共享 Task Pool/));
    expect(
      within(optOutDialog).getByLabelText(/同时收录到共享 Task Pool/),
    ).not.toBeChecked();
    await user.click(within(optOutDialog).getByRole('button', { name: '创建周期任务' }));

    // Task Pool badge inside Add Task modal shows 2 (opted-out task excluded)
    const addDialog = await openTopModal(user, '新增任务');
    expect(
      within(within(addDialog).getByRole('button', { name: '管理 Task Pool' })).getByText('2'),
    ).toBeInTheDocument();
    await user.click(within(addDialog).getByRole('button', { name: '关闭新增任务' }));

    // 4. Create & switch to Alt Profile, search Task Pool, and import both captured tasks
    await user.click(screen.getByRole('button', { name: '新建 Profile' }));
    const profileDialog = screen.getByRole('dialog');
    await user.type(within(profileDialog).getByLabelText(/Profile 名称/), '三号战区');
    await user.click(within(profileDialog).getByRole('button', { name: '创建并切换' }));

    // Empty Alt Profile shows quick CTA to import from Task Pool (2)
    await user.click(screen.getByRole('button', { name: /从 Task Pool 导入 \(2\)/ }));
    const poolImportDialog = screen.getByRole('dialog');
    expect(within(poolImportDialog).queryByText('主号私密备忘')).not.toBeInTheDocument();

    // Search filters Task Pool list
    const searchInput = within(poolImportDialog).getByLabelText('搜索 Task Pool');
    await user.type(searchInput, '国庆');
    expect(within(poolImportDialog).getByText('国庆限购商店')).toBeInTheDocument();
    expect(within(poolImportDialog).queryByText('Alloy Mine Rally')).not.toBeInTheDocument();

    await user.clear(searchInput);
    await user.click(within(poolImportDialog).getByLabelText('Alloy Mine Rally'));
    await user.click(within(poolImportDialog).getByLabelText('国庆限购商店'));
    await user.click(within(poolImportDialog).getByRole('button', { name: /导入选中任务 \(2\)/ }));

    const altChecklist = screen.getByLabelText('每日任务清单');
    expect(within(altChecklist).getByText('Alloy Mine Rally')).toBeInTheDocument();
    expect(within(altChecklist).getByText('0 / 3')).toBeInTheDocument();
    expect(within(altChecklist).getByText('国庆限购商店')).toBeInTheDocument();

    // 5. Switch back to Main Profile, edit Alloy Mine Rally and delete 国庆限购商店
    await user.click(screen.getByRole('button', { name: '切换到 Profile 主号指挥官' }));
    await user.click(screen.getByRole('button', { name: '编辑 Alloy Mine Rally' }));
    const editDialog = screen.getByRole('dialog');
    const editTitle = within(editDialog).getByLabelText(/编辑任务标题/);
    await user.clear(editTitle);
    await user.type(editTitle, '主号改名后的矿车');
    await user.click(within(editDialog).getByRole('button', { name: '保存修改' }));
    await user.click(screen.getByRole('button', { name: '删除 国庆限购商店' }));

    // Verify Task Pool still retains BOTH original entries intact
    const addDialog2 = await openTopModal(user, '新增任务');
    expect(
      within(within(addDialog2).getByRole('button', { name: '管理 Task Pool' })).getByText('2'),
    ).toBeInTheDocument();
    await user.click(within(addDialog2).getByRole('button', { name: '关闭新增任务' }));

    // Verify Alt Profile's independent copies were NEVER mutated or deleted
    await user.click(screen.getByRole('button', { name: '切换到 Profile 三号战区' }));
    const altChecklistAfter = screen.getByLabelText('每日任务清单');
    expect(within(altChecklistAfter).getByText('Alloy Mine Rally')).toBeInTheDocument();
    expect(within(altChecklistAfter).getByText('国庆限购商店')).toBeInTheDocument();
    expect(within(altChecklistAfter).queryByText('主号改名后的矿车')).not.toBeInTheDocument();
  });

  it('manages shared Task Pool entries directly via dedicated modal (search, edit, delete) without mutating existing Profile copies', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    // Create two tasks on Main Profile -> both auto-captured to Task Pool
    await addQuickDailyTask(user, 'Desert Supply Run');

    const limitedDialog = await openCreateLimitedModal(user);
    await user.type(within(limitedDialog).getByLabelText(/限时任务标题/), '星际空投活动');
    await user.click(within(limitedDialog).getByRole('button', { name: '创建限时任务' }));

    // Open dedicated Task Pool management modal from Add Task modal
    const poolModal = await openTaskPoolManagerFromHeader(user);
    expect(within(poolModal).getByText('共享 Task Pool 管理')).toBeInTheDocument();
    expect(within(poolModal).getByText('Desert Supply Run')).toBeInTheDocument();
    expect(within(poolModal).getByText('星际空投活动')).toBeInTheDocument();

    // Filter by search
    const searchInput = within(poolModal).getByLabelText('搜索任务池');
    await user.type(searchInput, 'Desert');
    expect(within(poolModal).getByText('Desert Supply Run')).toBeInTheDocument();
    expect(within(poolModal).queryByText('星际空投活动')).not.toBeInTheDocument();
    await user.clear(searchInput);

    // Edit "Desert Supply Run" directly in Task Pool -> rename to "Desert Supply (Pool v2)"
    await user.click(within(poolModal).getByRole('button', { name: '编辑任务池条目 Desert Supply Run' }));
    const editPoolModal = screen.getByRole('dialog');
    expect(within(editPoolModal).getByText('编辑 Task Pool 周期任务条目')).toBeInTheDocument();
    const titleInput = within(editPoolModal).getByLabelText(/编辑任务标题/);
    await user.clear(titleInput);
    await user.type(titleInput, 'Desert Supply (Pool v2)');
    await user.click(within(editPoolModal).getByRole('button', { name: '保存修改' }));

    // Returns to Task Pool modal showing updated entry
    const poolModalAfterEdit = screen.getByRole('dialog');
    expect(within(poolModalAfterEdit).getByText('Desert Supply (Pool v2)')).toBeInTheDocument();

    // Delete "星际空投活动" directly from Task Pool
    await user.click(within(poolModalAfterEdit).getByRole('button', { name: '删除任务池条目 星际空投活动' }));
    expect(within(poolModalAfterEdit).queryByText('星际空投活动')).not.toBeInTheDocument();
    await user.click(within(poolModalAfterEdit).getByRole('button', { name: '完成' }));

    // Main Profile's existing copies are completely unaffected by pool edit/delete
    const checklist = screen.getByLabelText('每日任务清单');
    expect(within(checklist).getByText('Desert Supply Run')).toBeInTheDocument();
    expect(within(checklist).getByText('星际空投活动')).toBeInTheDocument();

    // Persist across reload and verify Task Pool retains edited entry & deleted item stays gone
    unmount();
    render(<App env={env} />);
    const reloadedPoolModal = await openTaskPoolManagerFromHeader(user);
    expect(within(reloadedPoolModal).getByText('Desert Supply (Pool v2)')).toBeInTheDocument();
    expect(within(reloadedPoolModal).queryByText('星际空投活动')).not.toBeInTheDocument();
  });
});
