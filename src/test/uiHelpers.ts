import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

export async function openTopModal(
  user: UserEvent,
  label: '近7天完成率' | '服务器情报' | '长期目标' | '新增任务',
) {
  const toolbar = screen.getByRole('toolbar', { name: '顶部功能快捷栏' });
  await user.click(within(toolbar).getByRole('button', { name: new RegExp(label) }));
  return screen.getByRole('dialog');
}

export async function openProfileMenu(user: UserEvent) {
  await user.click(screen.getByTestId('active-profile-capsule'));
  return screen.getByRole('menu', { name: '切换角色档案' });
}

export async function switchProfileFromHeader(
  user: UserEvent,
  profileName: string,
) {
  const menu = await openProfileMenu(user);
  await user.click(
    within(menu).getByRole('menuitemradio', {
      name: new RegExp(`切换到角色档案 ${profileName}`),
    }),
  );
}

export async function openCreateProfileFromHeader(user: UserEvent) {
  const menu = await openProfileMenu(user);
  await user.click(within(menu).getByRole('button', { name: '新建角色档案' }));
  return screen.getByRole('dialog');
}

export async function openManageProfilesFromHeader(user: UserEvent) {
  const menu = await openProfileMenu(user);
  await user.click(within(menu).getByRole('button', { name: '管理角色档案' }));
  return screen.getByRole('dialog');
}

export async function addQuickDailyTask(
  user: UserEvent,
  title: string,
  notes?: string,
) {
  const dialog = await openTopModal(user, '新增任务');
  await user.type(within(dialog).getByLabelText(/任务标题/), title);
  if (notes) {
    await user.type(within(dialog).getByLabelText(/任务备注/), notes);
  }
  await user.click(within(dialog).getByRole('button', { name: /新增每日任务/ }));
}

export async function openCreateRecurringModal(user: UserEvent) {
  const addDialog = await openTopModal(user, '新增任务');
  await user.click(
    within(addDialog).getByRole('button', { name: /新建周期 \/ 计次任务/ }),
  );
  return screen.getByRole('dialog');
}

export async function openCreateLimitedModal(user: UserEvent) {
  const addDialog = await openTopModal(user, '新增任务');
  await user.click(
    within(addDialog).getByRole('button', { name: /新建限时活动任务/ }),
  );
  return screen.getByRole('dialog');
}

export async function openTemplateImportFromHeader(user: UserEvent) {
  const addDialog = await openTopModal(user, '新增任务');
  await user.click(
    within(addDialog).getByRole('button', { name: /导入模板 \/ 任务池/ }),
  );
  return screen.getByRole('dialog');
}

export async function openTaskPoolManagerFromHeader(user: UserEvent) {
  const addDialog = await openTopModal(user, '新增任务');
  await user.click(
    within(addDialog).getByRole('button', { name: '管理公共任务池' }),
  );
  return screen.getByRole('dialog');
}
