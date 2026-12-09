// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type Privy from '@privy-io/js-sdk-core';

import { initSigningPage } from '@/sign-page';
import { SignPagePlugin } from '@/sign-page-plugin/SignPagePlugin';
import { NotSignedInError } from '@/signing/errors';
import type { PrivyNearWallet } from '@/signing/signer';
import type { SignPageOptions, SignPageSession } from '@/types';

vi.mock('@/sign-page', () => ({ initSigningPage: vi.fn() }));

const WALLET_ADDRESS = '718c0ad670786cc74ed01f50c063361531b42417f78d04f691b9c8e21923c5d8';
const OPTIONS: SignPageOptions = { allowedOrigins: ['https://app.example.com'] };
const NOT_SIGNED_IN = 'User is not signed in to Privy';

let container: HTMLDivElement;
let root: Root;

function session(sign = vi.fn().mockResolvedValue(undefined), reject = vi.fn()): SignPageSession {
  return {
    payload: {
      kind: 'signMessage',
      message: 'hello',
      recipient: 'bob.near',
      nonce: new Uint8Array(32),
    },
    targetOrigin: 'https://app.example.com',
    sign,
    reject,
  };
}

function privyWhere(get: () => Promise<unknown>): Privy {
  return { user: { get: vi.fn(get) } } as unknown as Privy;
}

const signedIn = () =>
  privyWhere(async () => ({
    user: {
      linked_accounts: [
        { type: 'wallet', chain_type: 'near', id: 'wallet-id', address: WALLET_ADDRESS },
      ],
    },
  }));

const rejecting = (fields: Record<string, unknown>) =>
  privyWhere(async () => {
    throw Object.assign(new Error('privy failed'), fields);
  });

async function render(privy: Privy, options: SignPageOptions = OPTIONS) {
  await act(async () => {
    root.render(createElement(SignPagePlugin, { privy, options }));
  });
}

const text = () => container.textContent ?? '';
const closeButton = () =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === 'Close');
const approveButton = () =>
  [...container.querySelectorAll('button')].find((b) =>
    /^(Connect|Confirm)$/.test(b.textContent ?? ''),
  );

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(initSigningPage).mockResolvedValue(session());
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
});

describe('SignPagePlugin signed-out handling', () => {
  it('shows the approval screen for a signed-in user', async () => {
    await render(signedIn());

    expect(approveButton()).toBeDefined();
    expect(text()).not.toContain(NOT_SIGNED_IN);
  });

  it.each([
    ['user.get() finds no session', 'missing_or_invalid_token'],
    ['the session cannot sign', 'user_signer_sign_error'],
  ])('shows a not-signed-in message instead of the approval screen when %s', async (_, code) => {
    await render(rejecting({ code }));

    expect(text()).toContain(NOT_SIGNED_IN);
    expect(approveButton()).toBeUndefined();
  });

  it('Close reports NotSignedInError to the dApp instead of a plain window close', async () => {
    const reject = vi.fn();
    vi.mocked(initSigningPage).mockResolvedValue(session(undefined, reject));
    await render(rejecting({ code: 'missing_or_invalid_token' }));

    await act(async () => closeButton()!.click());

    expect(reject).toHaveBeenCalledTimes(1);
    expect(reject.mock.calls[0]![0]).toBeInstanceOf(NotSignedInError);
  });

  it('keeps the approval screen when the account lookup fails for another reason', async () => {
    await render(rejecting({ code: 'too_many_requests' }));

    expect(approveButton()).toBeDefined();
    expect(text()).not.toContain(NOT_SIGNED_IN);
  });

  it('does not look the user up when a wallet is passed in', async () => {
    const privy = rejecting({ code: 'missing_or_invalid_token' });
    const wallet = { id: 'wallet-id', address: WALLET_ADDRESS } as PrivyNearWallet;

    await render(privy, { ...OPTIONS, wallet });

    expect(privy.user.get).not.toHaveBeenCalled();
    expect(approveButton()).toBeDefined();
  });

  it('shows the not-signed-in message when signing fails because the session expired', async () => {
    const wallet = { id: 'wallet-id', address: WALLET_ADDRESS } as PrivyNearWallet;
    vi.mocked(initSigningPage).mockResolvedValue(
      session(vi.fn().mockRejectedValue(new NotSignedInError())),
    );
    await render(signedIn(), { ...OPTIONS, wallet });

    await act(async () => approveButton()!.click());

    expect(text()).toContain(NOT_SIGNED_IN);
  });

  it('keeps waiting for the signing request even when signed out', async () => {
    vi.mocked(initSigningPage).mockReturnValue(new Promise(() => undefined));
    await render(rejecting({ code: 'missing_or_invalid_token' }));

    expect(text()).toContain('Waiting for signing request');
  });
});
