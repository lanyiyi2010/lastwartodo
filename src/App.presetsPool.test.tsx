import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { createTestEnvironment } from './test/environment';
import {
  openCreateLimitedModal,
  openCreateProfileFromHeader,
  openCreateRecurringModal,
  openTaskPoolManagerFromHeader,
  openTemplateImportFromHeader,
  switchProfileFromHeader,
} from './test/uiHelpers';

describe('Ticket 04 — Bundled Presets, Shared Task Pool & Custom Templates with Subtasks', () => {
  it('shows updated 11-daily preset count copy, previews bundled Secret Tasks & Military Trucks with subtasks, and imports independent zero-progress copies across Profiles', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    render(<App env={env} />);

    // Onboarding empty-state copy reflects consolidated 11 daily presets (2 with subtasks)
    expect(
      screen.getByText(/11 项每日必做.*11 项周期\/周常\/月常/),
    ).toBeInTheDocument();

    // Open built-in preset picker
    await user.click(screen.getByRole('button', { name: /导入内置预设模板/ }));
    const presetDialog = screen.getByRole('dialog');
    expect(within(presetDialog).getByText(/\/ 22 项）/)).toBeInTheDocument();
    expect(within(presetDialog).getByText('含 3 项子任务')).toBeInTheDocument();
    expect(within(presetDialog).getByText('含 2 项子任务')).toBeInTheDocument();
    expect(within(presetDialog).getByText('发送秘密任务')).toBeInTheDocument();
    expect(within(presetDialog).getByText('协助秘密任务')).toBeInTheDocument();
    expect(within(presetDialog).getByText('抢夺秘密任务')).toBeInTheDocument();
    expect(within(presetDialog).getByText('派遣军用卡车')).toBeInTheDocument();
    expect(within(presetDialog).getByText('掠夺卡车')).toBeInTheDocument();

    // Select only 秘密任务 and 军用卡车 and import
    await user.click(within(presetDialog).getByRole('button', { name: '清空选择' }));
    await user.click(within(presetDialog).getByLabelText('秘密任务'));
    await user.click(within(presetDialog).getByLabelText('军用卡车'));
    await user.click(within(presetDialog).getByRole('button', { name: /导入选中任务 \(2\)/ }));

    const checklist = screen.getByLabelText('每日任务清单');
    expect(within(checklist).getByText('秘密任务')).toBeInTheDocument();
    expect(within(checklist).getByText('0/3')).toBeInTheDocument();
    expect(within(checklist).getByText('军用卡车')).toBeInTheDocument();
    expect(within(checklist).getByText('0/2')).toBeInTheDocument();
    // Expanded progress: 3 + 2 = 5
    const progressOverview = screen.getByLabelText('今日进度总览');
    expect(within(progressOverview).getByText('0 / 5')).toBeInTheDocument();

    // Complete 协助秘密任务 on Main Profile -> progress becomes 1 / 5
    await user.click(within(checklist).getByRole('checkbox', { name: '协助秘密任务' }));
    expect(within(checklist).getByText('1/3')).toBeInTheDocument();
    expect(within(progressOverview).getByText('1 / 5')).toBeInTheDocument();

    // Switch to a new Profile and import 秘密任务 -> must start at 0/3 (isolated from Main Profile)
    const profileDialog = await openCreateProfileFromHeader(user);
    await user.type(within(profileDialog).getByLabelText(/角色档案名称/), '二服小号');
    await user.click(within(profileDialog).getByRole('button', { name: '创建并切换' }));

    await user.click(screen.getByRole('button', { name: /导入内置预设模板/ }));
    const altPresetDialog = screen.getByRole('dialog');
    await user.click(within(altPresetDialog).getByRole('button', { name: '清空选择' }));
    await user.click(within(altPresetDialog).getByLabelText('秘密任务'));
    await user.click(within(altPresetDialog).getByRole('button', { name: /导入选中任务 \(1\)/ }));

    const altChecklist = screen.getByLabelText('每日任务清单');
    expect(within(altChecklist).getByText('0/3')).toBeInTheDocument();
    expect(
      within(altChecklist).getByRole('checkbox', { name: '协助秘密任务' }),
    ).not.toBeChecked();
  });

  it('captures bundled Recurring & Limited-Time tasks in Task Pool, shows badges & subtask summaries, supports full subtask editing in Task Pool modal without mutating Profile copies, and imports fresh copies', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    // 1. Create a Recurring Task with 2 subtasks (captured to Task Pool)
    const recurringDialog = await openCreateRecurringModal(user);
    await user.type(within(recurringDialog).getByLabelText(/任务标题/), '战区巡逻组合');
    await user.click(within(recurringDialog).getByRole('button', { name: '添加子任务' }));
    await user.type(within(recurringDialog).getByLabelText('子任务 1 标题'), '侦察雷达');
    await user.click(within(recurringDialog).getByRole('button', { name: '添加子任务' }));
    await user.type(within(recurringDialog).getByLabelText('子任务 2 标题'), '击杀野怪');
    await user.click(within(recurringDialog).getByLabelText('子任务 2 计次模式'));
    const sub2Target = within(recurringDialog).getByLabelText('子任务 2 目标次数');
    await user.clear(sub2Target);
    await user.type(sub2Target, '3');
    await user.click(within(recurringDialog).getByRole('button', { name: '创建周期任务' }));

    // 2. Create a Limited-Time Event Task with 2 subtasks (captured to Task Pool)
    const limitedDialog = await openCreateLimitedModal(user);
    await user.type(within(limitedDialog).getByLabelText(/限时任务标题/), '星火庆典');
    await user.click(within(limitedDialog).getByRole('button', { name: '添加子任务' }));
    await user.type(within(limitedDialog).getByLabelText('子任务 1 标题'), '每日签到');
    await user.click(within(limitedDialog).getByRole('button', { name: '添加子任务' }));
    await user.type(within(limitedDialog).getByLabelText('子任务 2 标题'), '收集徽章');
    await user.click(within(limitedDialog).getByLabelText('子任务 2 计次模式'));
    const limSub2Target = within(limitedDialog).getByLabelText('子任务 2 目标次数');
    await user.clear(limSub2Target);
    await user.type(limSub2Target, '4');
    await user.click(within(limitedDialog).getByRole('button', { name: '创建限时任务' }));

    // Tick one subtask on Main Profile so we verify imported copies start at zero
    const mainChecklist = screen.getByLabelText('每日任务清单');
    await user.click(within(mainChecklist).getByRole('checkbox', { name: '侦察雷达' }));
    await user.click(within(mainChecklist).getByRole('checkbox', { name: '每日签到' }));

    // 3. Open Task Pool management modal -> verify badges, subtask summaries & search by subtask title
    const poolModal = await openTaskPoolManagerFromHeader(user);
    expect(within(poolModal).getAllByText('含 2 项子任务')).toHaveLength(2);
    expect(within(poolModal).getByText('侦察雷达')).toBeInTheDocument();
    expect(within(poolModal).getByText('击杀野怪')).toBeInTheDocument();
    expect(within(poolModal).getByText('3/3')).toBeInTheDocument();
    expect(within(poolModal).getByText('每日签到')).toBeInTheDocument();
    expect(within(poolModal).getByText('收集徽章')).toBeInTheDocument();
    expect(within(poolModal).getByText('4/4')).toBeInTheDocument();

    const poolSearch = within(poolModal).getByLabelText('搜索任务池');
    await user.type(poolSearch, '收集徽章');
    expect(within(poolModal).getByText('星火庆典')).toBeInTheDocument();
    expect(within(poolModal).queryByText('战区巡逻组合')).not.toBeInTheDocument();
    await user.clear(poolSearch);

    // 4. Edit recurring pooled item -> verify existing subtasks load & add a 3rd subtask
    await user.click(
      within(poolModal).getByRole('button', { name: '编辑任务池条目 战区巡逻组合' }),
    );
    const editRecurringPool = screen.getByRole('dialog');
    expect(within(editRecurringPool).getByDisplayValue('侦察雷达')).toBeInTheDocument();
    expect(within(editRecurringPool).getByDisplayValue('击杀野怪')).toBeInTheDocument();
    await user.click(within(editRecurringPool).getByRole('button', { name: '添加子任务' }));
    await user.type(within(editRecurringPool).getByLabelText('子任务 3 标题'), '支援盟友');
    await user.click(within(editRecurringPool).getByRole('button', { name: '保存修改' }));

    const poolModalAfterRecEdit = screen.getByRole('dialog');
    expect(within(poolModalAfterRecEdit).getByText('含 3 项子任务')).toBeInTheDocument();
    expect(within(poolModalAfterRecEdit).getByText('支援盟友')).toBeInTheDocument();

    // Edit limited pooled item -> rename subtask 1
    await user.click(
      within(poolModalAfterRecEdit).getByRole('button', { name: '编辑任务池条目 星火庆典' }),
    );
    const editLimitedPool = screen.getByRole('dialog');
    const limSub1Input = within(editLimitedPool).getByLabelText('子任务 1 标题');
    await user.clear(limSub1Input);
    await user.type(limSub1Input, '庆典签到（池新版）');
    await user.click(within(editLimitedPool).getByRole('button', { name: '保存修改' }));

    const poolModalAfterLimEdit = screen.getByRole('dialog');
    expect(within(poolModalAfterLimEdit).getByText('庆典签到（池新版）')).toBeInTheDocument();
    await user.click(within(poolModalAfterLimEdit).getByRole('button', { name: '完成' }));

    // Main Profile's original tasks remain unchanged (still 2 subtasks each & checked progress preserved)
    const mainAfterPoolEdit = screen.getByLabelText('每日任务清单');
    expect(within(mainAfterPoolEdit).queryByText('支援盟友')).not.toBeInTheDocument();
    expect(within(mainAfterPoolEdit).queryByText('庆典签到（池新版）')).not.toBeInTheDocument();
    expect(within(mainAfterPoolEdit).getByRole('checkbox', { name: '侦察雷达' })).toBeChecked();

    // 5. Switch to Alt Profile -> open TemplateImportModal Pool tab -> verify badges & import both bundles
    const profileDialog = await openCreateProfileFromHeader(user);
    await user.type(within(profileDialog).getByLabelText(/角色档案名称/), '四服副号');
    await user.click(within(profileDialog).getByRole('button', { name: '创建并切换' }));

    await user.click(screen.getByRole('button', { name: /从公共任务池导入 \(2\)/ }));
    const poolImportDialog = screen.getByRole('dialog');
    expect(within(poolImportDialog).getByText('含 3 项子任务')).toBeInTheDocument();
    expect(within(poolImportDialog).getByText('支援盟友')).toBeInTheDocument();
    expect(within(poolImportDialog).getByText('庆典签到（池新版）')).toBeInTheDocument();

    await user.click(within(poolImportDialog).getByLabelText('战区巡逻组合'));
    await user.click(within(poolImportDialog).getByLabelText('星火庆典'));
    await user.click(within(poolImportDialog).getByRole('button', { name: /导入选中任务 \(2\)/ }));

    const altChecklist = screen.getByLabelText('每日任务清单');
    expect(within(altChecklist).getByText('支援盟友')).toBeInTheDocument();
    expect(within(altChecklist).getByText('庆典签到（池新版）')).toBeInTheDocument();
    expect(within(altChecklist).getByRole('checkbox', { name: '侦察雷达' })).not.toBeChecked();
    expect(
      within(altChecklist).getByRole('checkbox', { name: '庆典签到（池新版）' }),
    ).not.toBeChecked();
    expect(within(altChecklist).getByText('0/3')).toBeInTheDocument();
    expect(within(altChecklist).getByText('0/2')).toBeInTheDocument();

    // Reload persistence check
    unmount();
    render(<App env={env} />);
    const reloadedChecklist = screen.getByLabelText('每日任务清单');
    expect(within(reloadedChecklist).getByText('支援盟友')).toBeInTheDocument();
    expect(within(reloadedChecklist).getByText('庆典签到（池新版）')).toBeInTheDocument();

    // Main Profile still retains its original 2-subtask version
    await switchProfileFromHeader(user, '主号指挥官');
    expect(within(screen.getByLabelText('每日任务清单')).queryByText('支援盟友')).not.toBeInTheDocument();
  });

  it('saves bundled Recurring & Limited-Time tasks into a Custom Template with subtask badges/summaries and imports isolated copies across Profiles', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    render(<App env={env} />);

    // Create bundled recurring + bundled limited task on Main Profile
    const recDialog = await openCreateRecurringModal(user);
    await user.type(within(recDialog).getByLabelText(/任务标题/), '每日必做组合');
    await user.click(within(recDialog).getByRole('button', { name: '添加子任务' }));
    await user.type(within(recDialog).getByLabelText('子任务 1 标题'), '科技捐献');
    await user.click(within(recDialog).getByRole('button', { name: '添加子任务' }));
    await user.type(within(recDialog).getByLabelText('子任务 2 标题'), '体力领取');
    await user.click(within(recDialog).getByLabelText('子任务 2 计次模式'));
    const recSub2 = within(recDialog).getByLabelText('子任务 2 目标次数');
    await user.clear(recSub2);
    await user.type(recSub2, '2');
    await user.click(within(recDialog).getByRole('button', { name: '创建周期任务' }));

    const limDialog = await openCreateLimitedModal(user);
    await user.type(within(limDialog).getByLabelText(/限时任务标题/), '周末冲刺包');
    await user.click(within(limDialog).getByRole('button', { name: '添加子任务' }));
    await user.type(within(limDialog).getByLabelText('子任务 1 标题'), '消耗加速');
    await user.click(within(limDialog).getByRole('button', { name: '创建限时任务' }));

    // Complete 科技捐献 on Main Profile before saving template
    await user.click(
      within(screen.getByLabelText('每日任务清单')).getByRole('checkbox', { name: '科技捐献' }),
    );

    // Save as Custom Template
    const hubDialog = await openTemplateImportFromHeader(user);
    await user.click(within(hubDialog).getByRole('tab', { name: /自定义模板/ }));
    await user.type(within(hubDialog).getByLabelText(/自定义模板名称/), '带子任务全套模板');
    await user.click(within(hubDialog).getByRole('button', { name: /保存当前角色档案为模板/ }));

    const tplCard = within(hubDialog).getByTestId('custom-template-card-带子任务全套模板');
    expect(within(tplCard).getByText('含 2 项子任务')).toBeInTheDocument();
    expect(within(tplCard).getByText('含 1 项子任务')).toBeInTheDocument();
    expect(within(tplCard).getByText('科技捐献')).toBeInTheDocument();
    expect(within(tplCard).getByText('体力领取')).toBeInTheDocument();
    expect(within(tplCard).getByText('2/2')).toBeInTheDocument();
    expect(within(tplCard).getByText('消耗加速')).toBeInTheDocument();
    await user.click(within(hubDialog).getByRole('button', { name: '关闭模板导入' }));

    // Switch to Alt Profile and import the custom template
    const profileDialog = await openCreateProfileFromHeader(user);
    await user.type(within(profileDialog).getByLabelText(/角色档案名称/), '五服小号');
    await user.click(within(profileDialog).getByRole('button', { name: '创建并切换' }));

    const altHub = await openTemplateImportFromHeader(user);
    await user.click(within(altHub).getByRole('tab', { name: /自定义模板/ }));
    const altTplCard = within(altHub).getByTestId('custom-template-card-带子任务全套模板');
    await user.click(within(altTplCard).getByRole('button', { name: /导入所选 \(2\)/ }));

    const altChecklist = screen.getByLabelText('每日任务清单');
    expect(within(altChecklist).getByText('每日必做组合')).toBeInTheDocument();
    expect(within(altChecklist).getByText('周末冲刺包')).toBeInTheDocument();
    expect(within(altChecklist).getByRole('checkbox', { name: '科技捐献' })).not.toBeChecked();
    expect(within(altChecklist).getByText('0/2')).toBeInTheDocument();
    expect(within(altChecklist).getByText('0/1')).toBeInTheDocument();
  });

  it('shows opt-in capture checkbox (unchecked by default) when editing tasks, upserts updated parent+subtasks into Task Pool when checked, leaves pool untouched when unchecked, and hides checkbox inside TaskPoolModal', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    render(<App env={env} />);

    // Create a flat Recurring Task and a flat Limited-Time Event Task opted out of Task Pool
    const createRecDialog = await openCreateRecurringModal(user);
    await user.type(within(createRecDialog).getByLabelText(/任务标题/), '日常巡检');
    await user.click(within(createRecDialog).getByLabelText(/同时收录到公共任务池/));
    await user.click(within(createRecDialog).getByRole('button', { name: '创建周期任务' }));

    const createLimDialog = await openCreateLimitedModal(user);
    await user.type(within(createLimDialog).getByLabelText(/限时任务标题/), '限时演习');
    await user.click(within(createLimDialog).getByLabelText(/同时收录到公共任务池/));
    await user.click(within(createLimDialog).getByRole('button', { name: '创建限时任务' }));

    // 1. Edit Recurring Task WITHOUT checking capture -> Task Pool stays empty
    await user.click(screen.getByRole('button', { name: '编辑 日常巡检' }));
    const editRecWithoutCapture = screen.getByRole('dialog');
    const recCaptureCheckbox = within(editRecWithoutCapture).getByLabelText(/同时收录到公共任务池/);
    expect(recCaptureCheckbox).not.toBeChecked();
    await user.click(within(editRecWithoutCapture).getByRole('button', { name: '添加子任务' }));
    await user.type(within(editRecWithoutCapture).getByLabelText('子任务 1 标题'), '检查电厂');
    await user.click(within(editRecWithoutCapture).getByRole('button', { name: '保存修改' }));

    const emptyPoolModal = await openTaskPoolManagerFromHeader(user);
    expect(within(emptyPoolModal).queryByText('日常巡检')).not.toBeInTheDocument();
    await user.click(within(emptyPoolModal).getByRole('button', { name: '完成' }));

    // 2. Edit Recurring Task WITH capture checked -> upserts updated parent+subtasks bundle into Task Pool
    await user.click(screen.getByRole('button', { name: '编辑 日常巡检' }));
    const editRecWithCapture = screen.getByRole('dialog');
    await user.click(within(editRecWithCapture).getByRole('button', { name: '添加子任务' }));
    await user.type(within(editRecWithCapture).getByLabelText('子任务 2 标题'), '补充燃料');
    await user.click(within(editRecWithCapture).getByLabelText(/同时收录到公共任务池/));
    expect(within(editRecWithCapture).getByLabelText(/同时收录到公共任务池/)).toBeChecked();
    await user.click(within(editRecWithCapture).getByRole('button', { name: '保存修改' }));

    // 3. Edit Limited-Time Event Task WITH capture checked -> upserts bundled limited task into Task Pool
    await user.click(screen.getByRole('button', { name: '编辑 限时演习' }));
    const editLimWithCapture = screen.getByRole('dialog');
    expect(within(editLimWithCapture).getByLabelText(/同时收录到公共任务池/)).not.toBeChecked();
    await user.click(within(editLimWithCapture).getByRole('button', { name: '添加子任务' }));
    await user.type(within(editLimWithCapture).getByLabelText('子任务 1 标题'), '演习阶段一');
    await user.click(within(editLimWithCapture).getByLabelText(/同时收录到公共任务池/));
    await user.click(within(editLimWithCapture).getByRole('button', { name: '保存修改' }));

    // Verify both bundles exist in Task Pool and editing inside TaskPoolModal hides the capture checkbox
    const poolModal = await openTaskPoolManagerFromHeader(user);
    expect(within(poolModal).getByText('日常巡检')).toBeInTheDocument();
    expect(within(poolModal).getByText('检查电厂')).toBeInTheDocument();
    expect(within(poolModal).getByText('补充燃料')).toBeInTheDocument();
    expect(within(poolModal).getByText('含 2 项子任务')).toBeInTheDocument();
    expect(within(poolModal).getByText('限时演习')).toBeInTheDocument();
    expect(within(poolModal).getByText('演习阶段一')).toBeInTheDocument();
    expect(within(poolModal).getByText('含 1 项子任务')).toBeInTheDocument();

    await user.click(within(poolModal).getByRole('button', { name: '编辑任务池条目 日常巡检' }));
    const poolEditDialog = screen.getByRole('dialog');
    expect(within(poolEditDialog).queryByLabelText(/同时收录到公共任务池/)).not.toBeInTheDocument();
  });
});
