import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  ACCESS_GATE_STORAGE_KEY,
  NEUTRAL_APP_TITLE,
  UNLOCKED_APP_TITLE,
  hashAccessPasscode,
} from '../domain/accessGate';
import { createMemoryStorage, createTestEnvironment } from '../test/environment';
import { AccessGate } from './AccessGate';

// Known SHA-256 hex digest of "workspace-gate-v1:test-pass" produced by `node scripts/hash-passcode.mjs "test-pass"`
const KNOWN_TEST_PASS_HASH =
  '5910bc30663b96f35923baeb129b00d68186d5ac3c81ba88569a12fa66c76a1c';

describe('AccessGate — Neutral Lock Screen & Trusted Device Persistence', () => {
  it('computes the exact same salted SHA-256 hash as scripts/hash-passcode.mjs', async () => {
    const digest = await hashAccessPasscode('test-pass');
    expect(digest).toBe(KNOWN_TEST_PASS_HASH);
  });

  it('shows a completely neutral Workspace login screen before unlock, rejects wrong passcodes, unlocks and remembers this device across reloads, and supports 1-click locking in Settings', async () => {
    const user = userEvent.setup();
    const passcode = 'tactical-pass-99';
    const expectedHash = await hashAccessPasscode(passcode);
    const sessionStorage = createMemoryStorage();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const { unmount } = render(
      <AccessGate
        env={env}
        expectedPasscodeHash={expectedHash}
        sessionStorageAdapter={sessionStorage}
      />,
    );

    // 1. Neutral lock screen reveals nothing about Last War / tasks
    const gateScreen = screen.getByTestId('access-gate-screen');
    expect(within(gateScreen).getByText('Workspace')).toBeInTheDocument();
    expect(gateScreen.textContent).not.toMatch(/Last War|Server|任务|角色/);
    expect(screen.queryByTestId('app-shell')).not.toBeInTheDocument();
    expect(document.title).toBe(NEUTRAL_APP_TITLE);

    // "Remember this device" is checked by default for frictionless PC/mobile return visits
    const rememberCheckbox = within(gateScreen).getByRole('checkbox', {
      name: /记住此设备/,
    });
    expect(rememberCheckbox).toBeChecked();

    // 2. Wrong passcode stays locked with clear error feedback
    const input = within(gateScreen).getByLabelText('访问口令');
    await user.type(input, 'wrong-password');
    await user.click(within(gateScreen).getByRole('button', { name: '进入' }));
    expect(await within(gateScreen).findByRole('alert')).toHaveTextContent(
      /口令不正确/,
    );
    expect(screen.queryByTestId('app-shell')).not.toBeInTheDocument();

    // 3. Correct passcode unlocks lazy-loaded App & persists trusted device record
    await user.clear(input);
    await user.type(input, passcode);
    await user.click(within(gateScreen).getByRole('button', { name: '进入' }));

    expect(
      await screen.findByTestId('app-shell', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Last War Todo')).toBeInTheDocument();
    expect(document.title).toBe(UNLOCKED_APP_TITLE);
    expect(env.storage.getItem(ACCESS_GATE_STORAGE_KEY)).toContain(expectedHash);

    // 4. Reload on the same device skips the password screen completely
    unmount();
    const reloaded = render(
      <AccessGate
        env={env}
        expectedPasscodeHash={expectedHash}
        sessionStorageAdapter={createMemoryStorage()}
      />,
    );
    expect(
      await screen.findByTestId('app-shell', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('access-gate-screen')).not.toBeInTheDocument();

    // 5. Rotating passcode hash invalidates previously remembered devices
    reloaded.unmount();
    const rotatedHash = await hashAccessPasscode('brand-new-passcode');
    const rotated = render(
      <AccessGate
        env={env}
        expectedPasscodeHash={rotatedHash}
        sessionStorageAdapter={createMemoryStorage()}
      />,
    );
    expect(screen.getByTestId('access-gate-screen')).toBeInTheDocument();
    rotated.unmount();

    // 6. Re-mount with original hash, open Settings -> click "锁定页面" -> immediately returns to neutral lock screen
    render(
      <AccessGate
        env={env}
        expectedPasscodeHash={expectedHash}
        sessionStorageAdapter={sessionStorage}
      />,
    );
    expect(
      await screen.findByTestId('app-shell', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '打开设置' }));
    const settingsDialog = screen.getByRole('dialog', { name: '全局设置' });
    await user.click(within(settingsDialog).getByRole('button', { name: '锁定页面' }));

    expect(screen.getByTestId('access-gate-screen')).toBeInTheDocument();
    expect(env.storage.getItem(ACCESS_GATE_STORAGE_KEY)).toBeNull();
  });

  it('unlocks only for current session when Remember Device is unchecked, and bypasses gate when hash is not configured', async () => {
    const user = userEvent.setup();
    const passcode = 'session-only-pass';
    const expectedHash = await hashAccessPasscode(passcode);
    const sessionStorage = createMemoryStorage();
    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:00:00.000Z',
    });

    const first = render(
      <AccessGate
        env={env}
        expectedPasscodeHash={expectedHash}
        sessionStorageAdapter={sessionStorage}
      />,
    );

    const rememberCheckbox = screen.getByRole('checkbox', { name: /记住此设备/ });
    await user.click(rememberCheckbox);
    expect(rememberCheckbox).not.toBeChecked();

    await user.type(screen.getByLabelText('访问口令'), passcode);
    await user.click(screen.getByRole('button', { name: '进入' }));

    expect(
      await screen.findByTestId('app-shell', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(env.storage.getItem(ACCESS_GATE_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(ACCESS_GATE_STORAGE_KEY)).toContain(expectedHash);

    // Fresh session (new tab/browser restart) requires passcode again
    first.unmount();
    const freshSession = render(
      <AccessGate
        env={env}
        expectedPasscodeHash={expectedHash}
        sessionStorageAdapter={createMemoryStorage()}
      />,
    );
    expect(screen.getByTestId('access-gate-screen')).toBeInTheDocument();
    freshSession.unmount();

    // Without expectedPasscodeHash configured, App opens immediately
    render(<AccessGate env={env} expectedPasscodeHash="" />);
    expect(
      await screen.findByTestId('app-shell', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  });
});
