// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Privy from '@privy-io/js-sdk-core';
import type { FinalExecutionOutcome } from '@near-js/types';

import type {
  Account,
  AccountWithSignedMessage,
  SignedMessage,
  SignDelegateActionsResponse,
} from '@hot-labs/near-connect/build/types/index.js';
import {
  NoNearWalletError,
  NotSignedInError,
  UnsupportedSigningPayloadError,
  WindowOpenerClosedError,
} from '@/signing/errors';
import { buildRejectFn, buildSignFn, type PrivyNearWallet } from '@/signing/signer';
import { AccountWithPrivySigner } from '@/signing/account';
import { channelMsg, type SigningPayload } from '@/types';

const OPENER_ORIGIN = 'https://app.example.com';
const TEST_TARGET = OPENER_ORIGIN;

const TEST_WALLET_ADDRESS = '718c0ad670786cc74ed01f50c063361531b42417f78d04f691b9c8e21923c5d8';

const TEST_PAYLOAD: SigningPayload = {
  kind: 'signMessage',
  message: 'hello',
  recipient: 'bob.near',
  nonce: new Uint8Array(32),
};

const TEST_WALLET: PrivyNearWallet = {
  type: 'wallet',
  chain_type: 'near',
  id: 'wallet-id',
  address: TEST_WALLET_ADDRESS,
} as PrivyNearWallet;

const TEST_RESULT: SignedMessage = {
  accountId: TEST_WALLET_ADDRESS,
  publicKey: 'ed25519:11111111111111111111111111111111',
  signature: 'AQID',
};

const TEST_ACCOUNTS_RESULT: Account[] = [
  {
    accountId: TEST_WALLET_ADDRESS,
    publicKey: 'ed25519:11111111111111111111111111111111',
  },
];

const TEST_SIGN_IN_PAYLOAD: SigningPayload = {
  kind: 'signIn',
};

const TEST_SIGN_IN_AND_SIGN_MESSAGE_RESULT: AccountWithSignedMessage[] = [
  {
    accountId: TEST_WALLET_ADDRESS,
    publicKey: 'ed25519:11111111111111111111111111111111',
    signedMessage: TEST_RESULT,
  },
];

const TEST_SIGN_IN_AND_SIGN_MESSAGE_PAYLOAD: SigningPayload = {
  kind: 'signInAndSignMessage',
  messageParams: {
    message: 'hello',
    recipient: 'bob.near',
    nonce: new Uint8Array(32),
  },
};

const TEST_TX_PAYLOAD: SigningPayload = {
  kind: 'signAndSendTransaction',
  receiverId: 'bob.near',
  actions: [],
};

const TEST_DELEGATE_PAYLOAD: SigningPayload = {
  kind: 'signDelegateActions',
  network: 'mainnet',
  delegateActions: [{ receiverId: 'bob.near', actions: [] }],
};

const TEST_DELEGATE_RESULT: SignDelegateActionsResponse = {
  signedDelegateActions: ['base64action=='],
};

const TEST_TXS_PAYLOAD = {
  transactions: [
    { receiverId: 'bob.near', actions: [] },
    { receiverId: 'carol.near', actions: [] },
  ],
};

const TEST_BATCH_PAYLOAD: SigningPayload = {
  kind: 'signAndSendTransactions',
  ...TEST_TXS_PAYLOAD,
};

const TEST_TX_RESULT = {
  status: { SuccessValue: '' },
  transaction: {},
  transaction_outcome: {},
  receipts_outcome: [],
} as unknown as FinalExecutionOutcome;

const TEST_TX_RESULTS = [TEST_TX_RESULT, TEST_TX_RESULT] as FinalExecutionOutcome[];

let mockAccountInstance: {
  ncSignIn: ReturnType<typeof vi.fn>;
  ncSignInAndSignMessage: ReturnType<typeof vi.fn>;
  ncSignMessage: ReturnType<typeof vi.fn>;
  signAndSendTransaction: ReturnType<typeof vi.fn>;
  signAndSendTransactions: ReturnType<typeof vi.fn>;
  ncSignDelegateActions: ReturnType<typeof vi.fn>;
};

type MockPrivy = Privy & {
  logout: ReturnType<typeof vi.fn>;
};

vi.mock('@/signing/account', async () => {
  const actual = await vi.importActual('@/signing/account');
  // Must use `function`, not an arrow function — vitest v4 requires a constructable implementation.
  const MockAccountWithPrivySigner = vi.fn(function () {
    return mockAccountInstance;
  });
  return { ...actual, AccountWithPrivySigner: MockAccountWithPrivySigner };
});

function mockOpener() {
  const opener = { postMessage: vi.fn(), origin: OPENER_ORIGIN };
  vi.stubGlobal('opener', opener);
  return opener;
}

function mockPrivy(): MockPrivy {
  return {
    logout: vi.fn().mockResolvedValue(undefined),
    user: {
      get: vi.fn().mockResolvedValue({
        user: {
          linked_accounts: [
            {
              type: 'wallet',
              chain_type: 'near',
              id: TEST_WALLET.id,
              address: TEST_WALLET.address,
            },
          ],
        },
      }),
    },
    embeddedWallet: {
      getURL: vi.fn(),
      onMessage: vi.fn(),
      signWithUserSigner: vi.fn(),
    },
    setMessagePoster: vi.fn(),
  } as unknown as MockPrivy;
}

describe('buildSignFn()', () => {
  beforeEach(() => {
    mockAccountInstance = {
      ncSignIn: vi.fn().mockResolvedValue(TEST_ACCOUNTS_RESULT),
      ncSignInAndSignMessage: vi.fn().mockResolvedValue(TEST_SIGN_IN_AND_SIGN_MESSAGE_RESULT),
      ncSignMessage: vi.fn().mockResolvedValue(TEST_RESULT),
      signAndSendTransaction: vi.fn().mockResolvedValue(TEST_TX_RESULT),
      signAndSendTransactions: vi.fn().mockResolvedValue(TEST_TX_RESULTS),
      ncSignDelegateActions: vi.fn().mockResolvedValue(TEST_DELEGATE_RESULT),
    };
    vi.mocked(AccountWithPrivySigner).mockImplementation(function () {
      return mockAccountInstance as never;
    });
    mockOpener();
    vi.stubGlobal('close', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('does not log linked accounts or results by default', async () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const sign = buildSignFn(TEST_TARGET, mockPrivy(), TEST_PAYLOAD);

    await sign();

    expect(debug).not.toHaveBeenCalled();
  });

  it('retains detailed development logs when debug is enabled', async () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const sign = buildSignFn(TEST_TARGET, mockPrivy(), TEST_PAYLOAD, undefined, undefined, true);

    await sign();

    expect(debug).toHaveBeenCalledWith(
      '[privy-near-connect]',
      'User linked accounts fetched',
      expect.objectContaining({ accounts: expect.any(Array) }),
    );
    expect(debug).toHaveBeenCalledWith(
      '[privy-near-connect]',
      '→ RESULT posted',
      channelMsg.result(TEST_RESULT),
    );
  });

  it('can be called more than once and signs each time', async () => {
    const sign = buildSignFn(TEST_TARGET, mockPrivy(), TEST_PAYLOAD, TEST_WALLET);

    await sign();
    await sign();

    expect(mockAccountInstance.ncSignMessage).toHaveBeenCalledTimes(2);
  });

  it('throws WindowOpenerClosedError when window.opener is gone at sign time', async () => {
    const sign = buildSignFn(TEST_TARGET, mockPrivy(), TEST_PAYLOAD, TEST_WALLET);

    vi.stubGlobal('opener', null);
    await expect(sign()).rejects.toBeInstanceOf(WindowOpenerClosedError);
  });

  it('throws UnsupportedSigningPayloadError for unsupported payloads', async () => {
    const unsupportedPayload = { foo: 'bar' };
    const sign = buildSignFn(TEST_TARGET, mockPrivy(), unsupportedPayload as never, TEST_WALLET);

    await expect(sign()).rejects.toBeInstanceOf(UnsupportedSigningPayloadError);
  });

  it.each([
    ['signMessage', 'ncSignMessage', TEST_PAYLOAD, TEST_RESULT],
    ['signAndSendTransaction', 'signAndSendTransaction', TEST_TX_PAYLOAD, TEST_TX_RESULT],
    ['signAndSendTransactions', 'signAndSendTransactions', TEST_BATCH_PAYLOAD, TEST_TX_RESULTS],
    ['signIn', 'ncSignIn', TEST_SIGN_IN_PAYLOAD, TEST_ACCOUNTS_RESULT],
    [
      'signInAndSignMessage',
      'ncSignInAndSignMessage',
      TEST_SIGN_IN_AND_SIGN_MESSAGE_PAYLOAD,
      TEST_SIGN_IN_AND_SIGN_MESSAGE_RESULT,
    ],
    ['signDelegateActions', 'ncSignDelegateActions', TEST_DELEGATE_PAYLOAD, TEST_DELEGATE_RESULT],
  ] as const)(
    'routes a %s payload to account.%s, posts RESULT and closes the window',
    async (_, method, payload, result) => {
      const opener = mockOpener();
      const sign = buildSignFn(TEST_TARGET, mockPrivy(), payload, TEST_WALLET);

      await sign();

      expect(mockAccountInstance[method]).toHaveBeenCalledWith(payload);
      expect(opener.postMessage).toHaveBeenCalledWith(channelMsg.result(result), TEST_TARGET);
      expect(window.close).toHaveBeenCalled();
    },
  );

  it('fetches the user wallet only when wallet is not provided', async () => {
    const privy = mockPrivy();

    await buildSignFn(TEST_TARGET, privy, TEST_PAYLOAD)();
    expect(privy.user.get).toHaveBeenCalledTimes(1);

    await buildSignFn(TEST_TARGET, privy, TEST_PAYLOAD, TEST_WALLET)();
    expect(privy.user.get).toHaveBeenCalledTimes(1);
  });

  it('throws NoNearWalletError when no linked NEAR wallet exists', async () => {
    const privy = {
      ...mockPrivy(),
      user: {
        get: vi.fn().mockResolvedValue({ user: { linked_accounts: [] } }),
      },
    } as unknown as Privy;
    const sign = buildSignFn(TEST_TARGET, privy, TEST_PAYLOAD);

    await expect(sign()).rejects.toBeInstanceOf(NoNearWalletError);
  });

  it('reports NotSignedInError when user.get() rejects for a signed-out visitor', async () => {
    const opener = mockOpener();
    const privy = {
      ...mockPrivy(),
      user: {
        get: vi.fn().mockRejectedValue(
          Object.assign(new Error('No tokens found in storage'), {
            name: 'PrivyApiError',
            code: 'missing_or_invalid_token',
          }),
        ),
      },
    } as unknown as Privy;

    await expect(buildSignFn(TEST_TARGET, privy, TEST_PAYLOAD)()).rejects.toBeInstanceOf(
      NotSignedInError,
    );
    expect(opener.postMessage).toHaveBeenCalledWith(
      channelMsg.error({ type: 'NotSignedInError', message: new NotSignedInError().message }),
      TEST_TARGET,
    );
  });

  it('reports NotSignedInError when the session expires while signing with a preset wallet', async () => {
    mockAccountInstance.ncSignMessage.mockRejectedValue(
      Object.assign(new Error('User must be logged in to sign a message with the user signer'), {
        code: 'user_signer_sign_error',
      }),
    );
    const sign = buildSignFn(TEST_TARGET, mockPrivy(), TEST_PAYLOAD, TEST_WALLET);

    await expect(sign()).rejects.toBeInstanceOf(NotSignedInError);
  });

  it('rethrows any other error as is, reports it to the dApp as Error and closes the window', async () => {
    const opener = mockOpener();
    const rateLimited = Object.assign(new Error('Too many requests'), {
      name: 'PrivyApiError',
      code: 'too_many_requests',
    });
    mockAccountInstance.ncSignMessage.mockRejectedValue(rateLimited);
    const sign = buildSignFn(TEST_TARGET, mockPrivy(), TEST_PAYLOAD, TEST_WALLET);

    await expect(sign()).rejects.toBe(rateLimited);
    expect(opener.postMessage).toHaveBeenCalledWith(
      channelMsg.error({ type: 'Error', message: 'Too many requests' }),
      TEST_TARGET,
    );
    expect(opener.postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'RESULT' }),
      TEST_TARGET,
    );
    expect(window.close).toHaveBeenCalled();
  });

  it('keeps the outcomes that executed when the session expires mid-batch', async () => {
    const opener = mockOpener();
    mockAccountInstance.signAndSendTransactions.mockRejectedValue(
      Object.assign(new Error('User must be logged in to sign a message with the user signer'), {
        code: 'user_signer_sign_error',
        executedOutcomes: [TEST_TX_RESULT],
      }),
    );
    const sign = buildSignFn(TEST_TARGET, mockPrivy(), TEST_BATCH_PAYLOAD, TEST_WALLET);

    await expect(sign()).rejects.toBeInstanceOf(NotSignedInError);
    expect(opener.postMessage).toHaveBeenCalledWith(
      channelMsg.error({
        type: 'NotSignedInError',
        message: new NotSignedInError().message,
        payload: { executedOutcomes: [TEST_TX_RESULT] },
      }),
      TEST_TARGET,
    );
  });

  it('forwards the transaction hash of a failed transaction in the error payload', async () => {
    const opener = mockOpener();
    mockAccountInstance.signAndSendTransaction.mockRejectedValue(
      Object.assign(new Error('Not enough balance'), {
        name: 'NotEnoughBalanceError',
        txHash: 'tx-hash',
        blockHash: 'block-hash',
      }),
    );
    const sign = buildSignFn(TEST_TARGET, mockPrivy(), TEST_TX_PAYLOAD, TEST_WALLET);

    await expect(sign()).rejects.toThrow('Not enough balance');
    expect(opener.postMessage).toHaveBeenCalledWith(
      channelMsg.error({
        type: 'Error',
        message: 'Not enough balance',
        payload: { txHash: 'tx-hash', blockHash: 'block-hash' },
      }),
      TEST_TARGET,
    );
  });
});

describe('buildRejectFn()', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts the error to the opener and closes the window without signing', () => {
    const opener = mockOpener();
    vi.stubGlobal('close', vi.fn());

    buildRejectFn(TEST_TARGET)(new NotSignedInError());

    expect(opener.postMessage).toHaveBeenCalledWith(
      channelMsg.error({ type: 'NotSignedInError', message: new NotSignedInError().message }),
      TEST_TARGET,
    );
    expect(window.close).toHaveBeenCalled();
  });

  it('still closes the window when the opener is gone', () => {
    vi.stubGlobal('opener', null);
    vi.stubGlobal('close', vi.fn());

    buildRejectFn(TEST_TARGET)(new NotSignedInError());

    expect(window.close).toHaveBeenCalled();
  });
});
