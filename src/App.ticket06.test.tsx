import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { AVATAR_MAX_BYTES, estimateDataUrlByteSize } from './domain/avatar';
import { STORAGE_KEY } from './domain/store';
import type { AppState } from './domain/types';
import { createTestEnvironment } from './test/environment';
import { addQuickDailyTask, openTopModal } from './test/uiHelpers';

describe('Ticket 06 — Long-Term Goals Modal (Top Bar Trigger)', () => {
  it('hides Goals behind the top-bar button by default, opens directly expanded in a modal, supports milestone Goal CRUD, and never alters the daily progress bar', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    // Add 2 daily tasks and complete 1 -> daily progress bar is 1 / 2 (50%)
    await addQuickDailyTask(user, 'Secret Tasks');
    await addQuickDailyTask(user, 'Truck Dispatch');
    await user.click(screen.getByRole('checkbox', { name: /Secret Tasks/ }));

    const dailyProgressSection = screen.getByRole('region', { name: /今日进度总览/ });
    expect(within(dailyProgressSection).getByText('1 / 2')).toBeInTheDocument();
    expect(within(dailyProgressSection).getByText('50%')).toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: /今日任务进度/ }),
    ).toHaveAttribute('aria-valuenow', '50');

    // Goals panel is hidden on main canvas until clicking the top-bar button
    expect(screen.queryByRole('region', { name: /长期大目标/ })).not.toBeInTheDocument();

    // Click top-bar "长期目标" button -> opens modal directly expanded
    const goalsModal = await openTopModal(user, '长期目标');
    const goalsRegion = within(goalsModal).getByRole('region', { name: /长期大目标/ });

    // Create a simple milestone Goal (progress mode: none)
    await user.click(
      within(goalsRegion).getByRole('button', { name: /新增 Goal/ }),
    );
    const dialog = screen.getByRole('dialog', { name: /新增长期大目标/ });

    await user.type(within(dialog).getByLabelText(/目标标题/), '解锁 T10 兵种');
    await user.click(within(dialog).getByRole('button', { name: /科技/ }));
    await user.click(within(dialog).getByRole('button', { name: /无数值进度/ }));
    await user.type(within(dialog).getByLabelText(/目标日期/), '2026-09-01');
    await user.type(
      within(dialog).getByLabelText(/目标备注/),
      '特种部队科技冲满，优先金币攒够',
    );
    await user.click(within(dialog).getByRole('button', { name: /保存 Goal/ }));

    // Goal appears with milestone badge, no numeric progressbar inside the Goal card, top button badge shows 1
    const topToolbar = screen.getByRole('toolbar', { name: '顶部功能快捷栏' });
    expect(within(within(topToolbar).getByRole('button', { name: /长期目标/ })).getByText('1')).toBeInTheDocument();
    expect(within(goalsRegion).getByText('解锁 T10 兵种')).toBeInTheDocument();
    expect(within(goalsRegion).getByText(/2026-09-01/)).toBeInTheDocument();
    expect(
      within(goalsRegion).getByText('特种部队科技冲满，优先金币攒够'),
    ).toBeInTheDocument();
    expect(within(goalsRegion).queryByRole('progressbar')).not.toBeInTheDocument();

    // Daily progress bar is completely unaffected
    expect(within(dailyProgressSection).getByText('1 / 2')).toBeInTheDocument();
    expect(within(dailyProgressSection).getByText('50%')).toBeInTheDocument();

    // Close modal -> Goal hidden again, top button still shows badge 1
    await user.click(within(goalsModal).getByRole('button', { name: '关闭长期目标' }));
    expect(screen.queryByRole('region', { name: /长期大目标/ })).not.toBeInTheDocument();

    // Reload -> Goal persists and top button badge shows 1
    unmount();
    render(<App env={env} />);

    expect(screen.queryByRole('region', { name: /长期大目标/ })).not.toBeInTheDocument();
    const reloadedModal = await openTopModal(user, '长期目标');
    const reloadedGoalsRegion = within(reloadedModal).getByRole('region', { name: /长期大目标/ });

    // Edit, then delete Goal
    await user.click(
      within(reloadedGoalsRegion).getByRole('button', {
        name: /编辑 解锁 T10 兵种/,
      }),
    );
    const editDialog = screen.getByRole('dialog', { name: /编辑长期大目标/ });
    const titleInput = within(editDialog).getByLabelText(/目标标题/);
    await user.clear(titleInput);
    await user.type(titleInput, '解锁 T10 特种兵');
    await user.click(within(editDialog).getByRole('button', { name: /保存修改/ }));

    expect(
      within(reloadedGoalsRegion).getByText('解锁 T10 特种兵'),
    ).toBeInTheDocument();

    await user.click(
      within(reloadedGoalsRegion).getByRole('button', {
        name: /删除 解锁 T10 特种兵/,
      }),
    );
    expect(
      within(reloadedGoalsRegion).queryByText('解锁 T10 特种兵'),
    ).not.toBeInTheDocument();

    // Daily progress bar still 1 / 2 (50%)
    const reloadedDaily = screen.getByRole('region', { name: /今日进度总览/ });
    expect(within(reloadedDaily).getByText('1 / 2')).toBeInTheDocument();
    expect(within(reloadedDaily).getByText('50%')).toBeInTheDocument();
  });

  it('supports numeric progress (increment/decrement + direct edit) with compressed upload and star rating progress (half-star & star clicks) with external image URL', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(<App env={env} />);

    // Open Goals modal from top bar
    const goalsModal = await openTopModal(user, '长期目标');
    const goalsRegion = within(goalsModal).getByRole('region', { name: /长期大目标/ });

    // 1) Create numeric Goal with compressed local image upload
    await user.click(
      within(goalsRegion).getByRole('button', { name: /新增 Goal/ }),
    );
    const numericDialog = screen.getByRole('dialog', { name: /新增长期大目标/ });

    await user.type(
      within(numericDialog).getByLabelText(/目标标题/),
      '收集 Adam UR 碎片',
    );
    await user.click(
      within(numericDialog).getByRole('button', { name: '数值进度' }),
    );

    const currentInput = within(numericDialog).getByLabelText(/当前数值/);
    await user.clear(currentInput);
    await user.type(currentInput, '240');

    const targetInput = within(numericDialog).getByLabelText(/目标数值/);
    await user.clear(targetInput);
    await user.type(targetInput, '500');

    const unitInput = within(numericDialog).getByLabelText(/单位/);
    await user.clear(unitInput);
    await user.type(unitInput, '碎片');

    // Upload local image through injected compressAvatar
    await user.click(
      within(numericDialog).getByRole('button', { name: /本地上传/ }),
    );
    const largeHeroFile = new File(
      [new Uint8Array(120_000)],
      'adam-portrait.png',
      { type: 'image/png' },
    );
    await user.upload(
      within(numericDialog).getByLabelText(/上传目标图片/),
      largeHeroFile,
    );
    expect(
      await within(numericDialog).findByText(/压缩完成/),
    ).toBeInTheDocument();

    await user.click(
      within(numericDialog).getByRole('button', { name: /保存 Goal/ }),
    );

    // Verify numeric Goal renders with 240 / 500 碎片 (48%) and uploaded image
    expect(within(goalsRegion).getByText('240 / 500 碎片')).toBeInTheDocument();
    expect(
      within(goalsRegion).getByRole('progressbar', {
        name: /收集 Adam UR 碎片 进度/,
      }),
    ).toHaveAttribute('aria-valuenow', '48');
    const uploadedImg = within(goalsRegion).getByRole('img', {
      name: /收集 Adam UR 碎片 图标/,
    });
    expect(uploadedImg.getAttribute('src')).toMatch(/^data:image\/(webp|jpeg);base64,/);

    // Increment (+1 -> 241), decrement (-1 -> 240), then direct edit (-> 350 = 70%)
    await user.click(
      within(goalsRegion).getByRole('button', {
        name: /增加 收集 Adam UR 碎片 数值/,
      }),
    );
    expect(within(goalsRegion).getByText('241 / 500 碎片')).toBeInTheDocument();

    await user.click(
      within(goalsRegion).getByRole('button', {
        name: /减少 收集 Adam UR 碎片 数值/,
      }),
    );
    expect(within(goalsRegion).getByText('240 / 500 碎片')).toBeInTheDocument();

    await user.click(
      within(goalsRegion).getByRole('button', {
        name: /快速修改 收集 Adam UR 碎片 数值/,
      }),
    );
    const inlineInput = within(goalsRegion).getByLabelText(
      /收集 Adam UR 碎片 当前数值/,
    );
    await user.clear(inlineInput);
    await user.type(inlineInput, '350');
    await user.click(
      within(goalsRegion).getByRole('button', {
        name: /确认修改 收集 Adam UR 碎片 数值/,
      }),
    );
    expect(within(goalsRegion).getByText('350 / 500 碎片')).toBeInTheDocument();
    expect(
      within(goalsRegion).getByRole('progressbar', {
        name: /收集 Adam UR 碎片 进度/,
      }),
    ).toHaveAttribute('aria-valuenow', '70');

    // 2) Create star rating Goal with external image URL
    await user.click(
      within(goalsRegion).getByRole('button', { name: /新增 Goal/ }),
    );
    const starDialog = screen.getByRole('dialog', { name: /新增长期大目标/ });

    await user.type(
      within(starDialog).getByLabelText(/目标标题/),
      '将 Adam 升至 5★',
    );
    await user.click(
      within(starDialog).getByRole('button', { name: /星级进度/ }),
    );

    const starsCurrent = within(starDialog).getByLabelText(/当前星级/);
    await user.clear(starsCurrent);
    await user.type(starsCurrent, '3.5');

    const starsTarget = within(starDialog).getByLabelText(/目标星级/);
    await user.clear(starsTarget);
    await user.type(starsTarget, '5');

    await user.click(
      within(starDialog).getByRole('button', { name: /外链图片/ }),
    );
    await user.type(
      within(starDialog).getByLabelText(/自定义图片 URL/),
      'https://example.com/adam-star.png',
    );

    await user.click(
      within(starDialog).getByRole('button', { name: /保存 Goal/ }),
    );

    expect(within(goalsRegion).getByText('3.5★ / 5★')).toBeInTheDocument();
    expect(
      within(goalsRegion).getByRole('img', { name: /将 Adam 升至 5★ 图标/ }),
    ).toHaveAttribute('src', 'https://example.com/adam-star.png');

    // Step +0.5★ -> 4★ / 5★, step -0.5★ -> 3.5★ / 5★, click 5th star -> 5★ / 5★, click 5th star again -> 4.5★ / 5★
    await user.click(
      within(goalsRegion).getByRole('button', {
        name: /增加 将 Adam 升至 5★ 星级/,
      }),
    );
    expect(within(goalsRegion).getByText('4★ / 5★')).toBeInTheDocument();

    await user.click(
      within(goalsRegion).getByRole('button', {
        name: /减少 将 Adam 升至 5★ 星级/,
      }),
    );
    expect(within(goalsRegion).getByText('3.5★ / 5★')).toBeInTheDocument();

    await user.click(
      within(goalsRegion).getByRole('button', {
        name: /设置 将 Adam 升至 5★ 为 5 星/,
      }),
    );
    expect(within(goalsRegion).getByText('5★ / 5★')).toBeInTheDocument();

    await user.click(
      within(goalsRegion).getByRole('button', {
        name: /设置 将 Adam 升至 5★ 为 5 星/,
      }),
    );
    expect(within(goalsRegion).getByText('4.5★ / 5★')).toBeInTheDocument();

    // Verify persisted compressed image is within AVATAR_MAX_BYTES cap and both Goals survive reload
    const rawSaved = env.storage.getItem(STORAGE_KEY);
    expect(rawSaved).not.toBeNull();
    const parsedState = JSON.parse(rawSaved!) as AppState;
    const savedNumericGoal = parsedState.profiles[0].goals[0];
    expect(savedNumericGoal.icon.kind).toBe('upload');
    if (savedNumericGoal.icon.kind === 'upload') {
      expect(estimateDataUrlByteSize(savedNumericGoal.icon.dataUrl)).toBeLessThanOrEqual(
        AVATAR_MAX_BYTES,
      );
    }

    unmount();
    render(<App env={env} />);

    const reloadedModal = await openTopModal(user, '长期目标');
    const reloadedGoals = within(reloadedModal).getByRole('region', { name: /长期大目标/ });
    expect(within(reloadedGoals).getByText('350 / 500 碎片')).toBeInTheDocument();
    expect(within(reloadedGoals).getByText('4.5★ / 5★')).toBeInTheDocument();
  });

  it('archives and reopens completed Goals without losing history, isolates Goals across Profiles, and preserves Goals across Game Day rollover', async () => {
    const user = userEvent.setup();
    // 2026-06-15T01:59:55Z => Server Time 23:59:55 on 2026-06-14 (5s before rollover)
    const env = createTestEnvironment({
      initialNow: '2026-06-15T01:59:55.000Z',
    });

    render(<App env={env} />);

    // Add 1 daily task (unchecked -> 0 / 1, 0%)
    await addQuickDailyTask(user, 'Radar Tasks');
    const dailyProgress = screen.getByRole('region', { name: /今日进度总览/ });
    expect(within(dailyProgress).getByText('0 / 1')).toBeInTheDocument();

    // Open Goals modal on Main Profile and add a building Goal
    const goalsModal = await openTopModal(user, '长期目标');
    const goalsRegion = within(goalsModal).getByRole('region', { name: /长期大目标/ });

    await user.click(
      within(goalsRegion).getByRole('button', { name: /新增 Goal/ }),
    );
    const dialog = screen.getByRole('dialog', { name: /新增长期大目标/ });
    await user.type(within(dialog).getByLabelText(/目标标题/), '总部升至 30 级');
    await user.click(within(dialog).getByRole('button', { name: /建筑/ }));
    await user.click(within(dialog).getByRole('button', { name: '数值进度' }));

    const cur = within(dialog).getByLabelText(/当前数值/);
    await user.clear(cur);
    await user.type(cur, '29');
    const tgt = within(dialog).getByLabelText(/目标数值/);
    await user.clear(tgt);
    await user.type(tgt, '30');
    const unit = within(dialog).getByLabelText(/单位/);
    await user.clear(unit);
    await user.type(unit, '级');

    await user.type(within(dialog).getByLabelText(/目标日期/), '2026-07-20');
    await user.type(within(dialog).getByLabelText(/目标备注/), '缺钢材与金币');
    await user.click(within(dialog).getByRole('button', { name: /保存 Goal/ }));

    // Complete & archive Goal -> active drops to 0, archived drawer appears, daily progress bar stays 0 / 1
    await user.click(
      within(goalsRegion).getByRole('button', {
        name: /完成并归档 总部升至 30 级/,
      }),
    );
    expect(within(dailyProgress).getByText('0 / 1')).toBeInTheDocument();
    expect(within(dailyProgress).getByText('0%')).toBeInTheDocument();

    // View archived Goals drawer -> history/notes/progress preserved
    await user.click(
      within(goalsRegion).getByRole('button', { name: /查看已归档 \(1\)/ }),
    );
    expect(within(goalsRegion).getByText('总部升至 30 级')).toBeInTheDocument();
    expect(within(goalsRegion).getByText('29 / 30 级')).toBeInTheDocument();
    expect(within(goalsRegion).getByText('缺钢材与金币')).toBeInTheDocument();
    expect(within(goalsRegion).getByText(/2026-07-20/)).toBeInTheDocument();

    // Reopen completed Goal -> returns to active list with all data intact
    await user.click(
      within(goalsRegion).getByRole('button', {
        name: /重新打开 总部升至 30 级/,
      }),
    );
    expect(within(goalsRegion).getByText('29 / 30 级')).toBeInTheDocument();
    expect(within(goalsRegion).getByText('缺钢材与金币')).toBeInTheDocument();

    // Close modal, create a second Profile -> Goals strictly isolated
    await user.click(within(goalsModal).getByRole('button', { name: '关闭长期目标' }));
    await user.click(screen.getByRole('button', { name: '新建 Profile' }));
    const profileDialog = screen.getByRole('dialog');
    await user.type(within(profileDialog).getByLabelText(/Profile 名称/), '二服小号');
    await user.type(within(profileDialog).getByLabelText(/所在 Server 编号/), '208');
    await user.click(within(profileDialog).getByRole('button', { name: '创建并切换' }));

    const altGoalsModal = await openTopModal(user, '长期目标');
    const altGoalsRegion = within(altGoalsModal).getByRole('region', { name: /长期大目标/ });
    expect(
      within(altGoalsRegion).queryByText('总部升至 30 级'),
    ).not.toBeInTheDocument();

    await user.click(
      within(altGoalsRegion).getByRole('button', { name: /新增 Goal/ }),
    );
    const altGoalDialog = screen.getByRole('dialog', { name: /新增长期大目标/ });
    await user.type(
      within(altGoalDialog).getByLabelText(/目标标题/),
      '小号科技冲 T9',
    );
    await user.click(
      within(altGoalDialog).getByRole('button', { name: /保存 Goal/ }),
    );
    expect(
      within(altGoalsRegion).getByText('小号科技冲 T9'),
    ).toBeInTheDocument();
    await user.click(within(altGoalsModal).getByRole('button', { name: '关闭长期目标' }));

    // Switch back to Main Profile -> Main's Goal intact, Alt's Goal hidden
    await user.click(
      screen.getByRole('button', { name: '切换到 Profile 主号指挥官' }),
    );

    // Complete today's daily task (1/1 = 100%), then cross UTC-2 Game Day rollover
    await user.click(screen.getByRole('checkbox', { name: /Radar Tasks/ }));
    expect(within(dailyProgress).getByText('1 / 1')).toBeInTheDocument();

    act(() => {
      env.clock.advanceBy(10_000);
    });

    // Daily task resets to 0 / 1, while Goal stays untouched!
    expect(within(dailyProgress).getByText('0 / 1')).toBeInTheDocument();
    const mainGoalsModal = await openTopModal(user, '长期目标');
    const mainGoalsRegion = within(mainGoalsModal).getByRole('region', { name: /长期大目标/ });
    expect(within(mainGoalsRegion).getByText('总部升至 30 级')).toBeInTheDocument();
    expect(within(mainGoalsRegion).getByText('29 / 30 级')).toBeInTheDocument();
    expect(
      within(mainGoalsRegion).queryByText('小号科技冲 T9'),
    ).not.toBeInTheDocument();
  });
});
