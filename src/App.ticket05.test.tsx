import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { createTestEnvironment } from './test/environment';
import {
  addQuickDailyTask,
  openCreateLimitedModal,
  openCreateProfileFromHeader,
  openCreateRecurringModal,
  openTaskPoolManagerFromHeader,
  openTemplateImportFromHeader,
  openTopModal,
  switchProfileFromHeader,
} from './test/uiHelpers';

describe('Ticket 05 — Built-in Last War Preset Templates, Custom Templates & Shared Task Pool', () => {
  it('offers built-in Chinese preset picker on first launch and anytime from a Profile with exact Daily/Periodic roster, exclusions, group & item toggles, and independent imported tasks', async () => {
    const user = userEvent.setup();
    // Monday 2026-01-05T05:00:00Z => Game Day 2026-01-05 (Week 1 Mon, anchor 2026-01-05)
    const env = createTestEnvironment({
      initialNow: '2026-01-05T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    // First-launch empty Profile shows non-blocking onboarding CTA to open preset picker
    const onboardingBtn = screen.getByRole('button', { name: /导入内置预设模板/ });
    await user.click(onboardingBtn);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('全选 每日必做')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('全选 周期 / 周常 / 月常')).toBeInTheDocument();

    // Verify key curated items are visible in Chinese and excluded items are absent
    expect(within(dialog).getByLabelText('秘密任务')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('军用卡车')).toBeInTheDocument();
    expect(within(dialog).getByText('含 3 项子任务')).toBeInTheDocument();
    expect(within(dialog).getByText('含 2 项子任务')).toBeInTheDocument();
    expect(within(dialog).getByText('发送秘密任务')).toBeInTheDocument();
    expect(within(dialog).getByText('协助秘密任务')).toBeInTheDocument();
    expect(within(dialog).getByText('抢夺秘密任务')).toBeInTheDocument();
    expect(within(dialog).getByText('派遣军用卡车')).toBeInTheDocument();
    expect(within(dialog).getByText('掠夺卡车')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('免费体力（2次）')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('联盟对决（VS 每日主题）')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('元帅守卫')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('丧尸入侵')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('将军试炼')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('狂暴首领')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('末日降临')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('风暴竞技场')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('3v3 乱斗')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('荣耀商店')).toBeInTheDocument();

    expect(within(dialog).queryByText(/Free Recruit|免费招募/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Alliance Help|点赞/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Desert Storm|沙漠风暴/i)).not.toBeInTheDocument();

    // Clear all, then select specific items across Daily & Periodic groups
    await user.click(within(dialog).getByRole('button', { name: '清空选择' }));
    await user.click(within(dialog).getByLabelText('秘密任务'));
    await user.click(within(dialog).getByLabelText('免费体力（2次）'));
    await user.click(within(dialog).getByLabelText('联盟对决（VS 每日主题）'));
    await user.click(within(dialog).getByLabelText('风暴竞技场'));
    await user.click(within(dialog).getByLabelText('荣耀商店'));

    await user.click(within(dialog).getByRole('button', { name: /导入选中任务 \(5\)/ }));

    // Modal closes and imported tasks appear with accurate Counter targets & scheduling
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const checklist = screen.getByLabelText('每日任务清单');
    expect(within(checklist).getByText('秘密任务')).toBeInTheDocument();
    expect(within(checklist).getByText('0/3')).toBeInTheDocument();
    expect(within(checklist).getByText('发送秘密任务')).toBeInTheDocument();
    expect(within(checklist).getByText('0 / 5')).toBeInTheDocument();
    expect(within(checklist).getByText('协助秘密任务')).toBeInTheDocument();
    expect(within(checklist).getByText('抢夺秘密任务')).toBeInTheDocument();
    expect(within(checklist).getByText('0 / 4')).toBeInTheDocument();
    expect(within(checklist).getByText('免费体力（2次）')).toBeInTheDocument();
    expect(within(checklist).getByText('0 / 2')).toBeInTheDocument();
    expect(within(checklist).getByText('联盟对决（VS 每日主题）')).toBeInTheDocument();
    expect(within(checklist).getByText('风暴竞技场')).toBeInTheDocument();
    // 荣耀商店 is lastDayOfMonth -> not scheduled on Jan 5 -> in unscheduled section
    expect(within(checklist).queryByText('荣耀商店')).not.toBeInTheDocument();
    expect(screen.getByLabelText('非今日排期任务')).toBeInTheDocument();
    expect(screen.getByText('0 / 6')).toBeInTheDocument();

    // Can also reopen Template picker anytime via top-bar Add Task modal, and group toggle works
    const dialog2 = await openTemplateImportFromHeader(user);
    await user.click(within(dialog2).getByRole('button', { name: '清空选择' }));
    await user.click(within(dialog2).getByLabelText('全选 周期 / 周常 / 月常'));
    expect(within(dialog2).getByRole('button', { name: /导入选中任务 \(11\)/ })).toBeEnabled();
    await user.click(within(dialog2).getByRole('button', { name: '关闭模板导入' }));

    // Persists across reload
    unmount();
    render(<App env={env} />);
    const reloadedChecklist = screen.getByLabelText('每日任务清单');
    expect(within(reloadedChecklist).getByText('秘密任务')).toBeInTheDocument();
    expect(within(reloadedChecklist).getByText('0/3')).toBeInTheDocument();
    expect(within(reloadedChecklist).getByText('0 / 5')).toBeInTheDocument();
  });

  it('saves any Profile tasks as a named Custom Template, selectively imports into another Profile as independent copies, and deletes templates cleanly', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    // Populate Main Profile with 2 tasks
    const taskDialog = await openCreateRecurringModal(user);
    await user.type(within(taskDialog).getByLabelText(/任务标题/), '秘密任务');
    await user.click(within(taskDialog).getByRole('button', { name: /计次模式/ }));
    await user.click(within(taskDialog).getByRole('button', { name: '创建周期任务' }));

    await addQuickDailyTask(user, '雷达任务');

    // Open Template Hub -> Custom Templates tab -> Save current Profile as custom template
    const hubDialog = await openTemplateImportFromHeader(user);
    await user.click(within(hubDialog).getByRole('tab', { name: /自定义模板/ }));
    await user.type(within(hubDialog).getByLabelText(/自定义模板名称/), '我的主力配置');
    await user.type(within(hubDialog).getByLabelText(/模板说明/), '高活跃主力号标准日常');
    await user.click(within(hubDialog).getByRole('button', { name: /保存当前角色档案为模板/ }));

    expect(within(hubDialog).getByText('我的主力配置')).toBeInTheDocument();
    expect(within(hubDialog).getByText('高活跃主力号标准日常')).toBeInTheDocument();
    await user.click(within(hubDialog).getByRole('button', { name: '关闭模板导入' }));

    // Create a second Profile ("小号二队")
    const profileDialog = await openCreateProfileFromHeader(user);
    await user.type(within(profileDialog).getByLabelText(/角色档案名称/), '小号二队');
    await user.click(within(profileDialog).getByRole('button', { name: '创建并切换' }));

    // Open Custom Templates on Alt Profile -> uncheck 雷达任务 -> selectively import only 秘密任务
    const altHub = await openTemplateImportFromHeader(user);
    await user.click(within(altHub).getByRole('tab', { name: /自定义模板/ }));

    const tplCard = within(altHub).getByTestId('custom-template-card-我的主力配置');
    await user.click(within(tplCard).getByLabelText('雷达任务'));
    await user.click(within(tplCard).getByRole('button', { name: /导入所选 \(1\)/ }));

    // Alt Profile has ONLY 秘密任务 (independent copy with 5/5 counter)
    const altChecklist = screen.getByLabelText('每日任务清单');
    expect(within(altChecklist).getByText('秘密任务')).toBeInTheDocument();
    expect(within(altChecklist).getByText('0 / 5')).toBeInTheDocument();
    expect(within(altChecklist).queryByText('雷达任务')).not.toBeInTheDocument();

    // Delete custom template and confirm imported task remains & persists
    const altHub2 = await openTemplateImportFromHeader(user);
    await user.click(within(altHub2).getByRole('tab', { name: /自定义模板/ }));
    await user.click(within(altHub2).getByRole('button', { name: '删除自定义模板 我的主力配置' }));
    expect(within(altHub2).queryByText('我的主力配置')).not.toBeInTheDocument();
    await user.click(within(altHub2).getByRole('button', { name: '关闭模板导入' }));

    unmount();
    render(<App env={env} />);
    expect(within(screen.getByLabelText('每日任务清单')).getByText('秘密任务')).toBeInTheDocument();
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
      within(recurringDialog).getByLabelText(/同时收录到公共任务池/),
    ).toBeChecked();
    await user.type(within(recurringDialog).getByLabelText(/任务标题/), '联盟矿车集结');
    await user.type(within(recurringDialog).getByLabelText(/任务备注/), '每日三次联盟矿车');
    await user.click(within(recurringDialog).getByRole('button', { name: /计次模式/ }));
    const targetInput = within(recurringDialog).getByLabelText(/目标次数/);
    await user.clear(targetInput);
    await user.type(targetInput, '3');
    await user.click(within(recurringDialog).getByRole('button', { name: '创建周期任务' }));

    // 2. Create a Limited-Time Event Task via modal (capture checkbox ON by default)
    const limitedDialog = await openCreateLimitedModal(user);
    expect(
      within(limitedDialog).getByLabelText(/同时收录到公共任务池/),
    ).toBeChecked();
    await user.type(within(limitedDialog).getByLabelText(/限时任务标题/), '国庆限购商店');
    await user.type(within(limitedDialog).getByLabelText(/任务备注/), '优先换金碎');
    await user.click(within(limitedDialog).getByRole('button', { name: '创建限时任务' }));

    // 3. Create an opted-out Recurring Task (uncheck capture checkbox) -> should NOT enter Task Pool
    const optOutDialog = await openCreateRecurringModal(user);
    await user.type(within(optOutDialog).getByLabelText(/任务标题/), '主号私密备忘');
    await user.click(within(optOutDialog).getByLabelText(/同时收录到公共任务池/));
    expect(
      within(optOutDialog).getByLabelText(/同时收录到公共任务池/),
    ).not.toBeChecked();
    await user.click(within(optOutDialog).getByRole('button', { name: '创建周期任务' }));

    // Task Pool badge inside Add Task modal shows 2 (opted-out task excluded)
    const addDialog = await openTopModal(user, '新增任务');
    expect(
      within(within(addDialog).getByRole('button', { name: '管理公共任务池' })).getByText('2'),
    ).toBeInTheDocument();
    await user.click(within(addDialog).getByRole('button', { name: '关闭新增任务' }));

    // 4. Create & switch to Alt Profile, search Task Pool, and import both captured tasks
    const profileDialog = await openCreateProfileFromHeader(user);
    await user.type(within(profileDialog).getByLabelText(/角色档案名称/), '三号战区');
    await user.click(within(profileDialog).getByRole('button', { name: '创建并切换' }));

    // Empty Alt Profile shows quick CTA to import from Task Pool (2)
    await user.click(screen.getByRole('button', { name: /从公共任务池导入 \(2\)/ }));
    const poolImportDialog = screen.getByRole('dialog');
    expect(within(poolImportDialog).queryByText('主号私密备忘')).not.toBeInTheDocument();

    // Search filters Task Pool list
    const searchInput = within(poolImportDialog).getByLabelText('搜索公共任务池');
    await user.type(searchInput, '国庆');
    expect(within(poolImportDialog).getByText('国庆限购商店')).toBeInTheDocument();
    expect(within(poolImportDialog).queryByText('联盟矿车集结')).not.toBeInTheDocument();

    await user.clear(searchInput);
    await user.click(within(poolImportDialog).getByLabelText('联盟矿车集结'));
    await user.click(within(poolImportDialog).getByLabelText('国庆限购商店'));
    await user.click(within(poolImportDialog).getByRole('button', { name: /导入选中任务 \(2\)/ }));

    const altChecklist = screen.getByLabelText('每日任务清单');
    expect(within(altChecklist).getByText('联盟矿车集结')).toBeInTheDocument();
    expect(within(altChecklist).getByText('0 / 3')).toBeInTheDocument();
    expect(within(altChecklist).getByText('国庆限购商店')).toBeInTheDocument();

    // 5. Switch back to Main Profile, edit 联盟矿车集结 and delete 国庆限购商店
    await switchProfileFromHeader(user, '主号指挥官');
    await user.click(screen.getByRole('button', { name: '编辑 联盟矿车集结' }));
    const editDialog = screen.getByRole('dialog');
    const editTitle = within(editDialog).getByLabelText(/编辑任务标题/);
    await user.clear(editTitle);
    await user.type(editTitle, '主号改名后的矿车');
    await user.click(within(editDialog).getByRole('button', { name: '保存修改' }));
    await user.click(screen.getByRole('button', { name: '删除 国庆限购商店' }));

    // Verify Task Pool still retains BOTH original entries intact
    const addDialog2 = await openTopModal(user, '新增任务');
    expect(
      within(within(addDialog2).getByRole('button', { name: '管理公共任务池' })).getByText('2'),
    ).toBeInTheDocument();
    await user.click(within(addDialog2).getByRole('button', { name: '关闭新增任务' }));

    // Verify Alt Profile's independent copies were NEVER mutated or deleted
    await switchProfileFromHeader(user, '三号战区');
    const altChecklistAfter = screen.getByLabelText('每日任务清单');
    expect(within(altChecklistAfter).getByText('联盟矿车集结')).toBeInTheDocument();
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
    await addQuickDailyTask(user, '沙漠补给运输');

    const limitedDialog = await openCreateLimitedModal(user);
    await user.type(within(limitedDialog).getByLabelText(/限时任务标题/), '星际空投活动');
    await user.click(within(limitedDialog).getByRole('button', { name: '创建限时任务' }));

    // Open dedicated Task Pool management modal from Add Task modal
    const poolModal = await openTaskPoolManagerFromHeader(user);
    expect(within(poolModal).getByText('公共任务池管理')).toBeInTheDocument();
    expect(within(poolModal).getByText('沙漠补给运输')).toBeInTheDocument();
    expect(within(poolModal).getByText('星际空投活动')).toBeInTheDocument();

    // Filter by search
    const searchInput = within(poolModal).getByLabelText('搜索任务池');
    await user.type(searchInput, '沙漠');
    expect(within(poolModal).getByText('沙漠补给运输')).toBeInTheDocument();
    expect(within(poolModal).queryByText('星际空投活动')).not.toBeInTheDocument();
    await user.clear(searchInput);

    // Edit "沙漠补给运输" directly in Task Pool -> rename to "沙漠补给（任务池新版）"
    await user.click(within(poolModal).getByRole('button', { name: '编辑任务池条目 沙漠补给运输' }));
    const editPoolModal = screen.getByRole('dialog');
    expect(within(editPoolModal).getByText('编辑公共任务池周期任务条目')).toBeInTheDocument();
    const titleInput = within(editPoolModal).getByLabelText(/编辑任务标题/);
    await user.clear(titleInput);
    await user.type(titleInput, '沙漠补给（任务池新版）');
    await user.click(within(editPoolModal).getByRole('button', { name: '保存修改' }));

    // Returns to Task Pool modal showing updated entry
    const poolModalAfterEdit = screen.getByRole('dialog');
    expect(within(poolModalAfterEdit).getByText('沙漠补给（任务池新版）')).toBeInTheDocument();

    // Delete "星际空投活动" directly from Task Pool
    await user.click(within(poolModalAfterEdit).getByRole('button', { name: '删除任务池条目 星际空投活动' }));
    expect(within(poolModalAfterEdit).queryByText('星际空投活动')).not.toBeInTheDocument();
    await user.click(within(poolModalAfterEdit).getByRole('button', { name: '完成' }));

    // Main Profile's existing copies are completely unaffected by pool edit/delete
    const checklist = screen.getByLabelText('每日任务清单');
    expect(within(checklist).getByText('沙漠补给运输')).toBeInTheDocument();
    expect(within(checklist).getByText('星际空投活动')).toBeInTheDocument();

    // Persist across reload and verify Task Pool retains edited entry & deleted item stays gone
    unmount();
    render(<App env={env} />);
    const reloadedPoolModal = await openTaskPoolManagerFromHeader(user);
    expect(within(reloadedPoolModal).getByText('沙漠补给（任务池新版）')).toBeInTheDocument();
    expect(within(reloadedPoolModal).queryByText('星际空投活动')).not.toBeInTheDocument();
  });
});
