// @vitest-environment happy-dom
import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type {
  Account,
  NearWalletBase,
  WalletManifest,
} from '@hot-labs/near-connect/build/types/index.js';
import { channelMsg, CHANNEL_SOURCE, type ChannelMsg } from '@/types';
import type { FinalExecutionOutcome } from '@near-js/types';

// ---- popup factory -------------------------------------------------------

type FakePopup = {
  postMessage: ReturnType<typeof vi.fn>;
  readonly closed: boolean;
  close(): void;
  windowIdPromise: Promise<string | null>;
};

function makePopup({ blocked = false }: { blocked?: boolean } = {}): FakePopup {
  let closed = false;
  return {
    postMessage: vi.fn(),
    get closed() {
      return closed;
    },
    close() {
      closed = true;
    },
    windowIdPromise: Promise.resolve(blocked ? null : 'fake-window-id'),
  };
}

// ---- helpers -------------------------------------------------------

/** Dispatch a ChannelMsg from the sign page into the main window. */
function send(data: ChannelMsg) {
  window.dispatchEvent(new MessageEvent('message', { data }));
}

// Sends a message the types would not allow, as an older or broken sign page might.
function sendRaw(data: unknown) {
  window.dispatchEvent(new MessageEvent('message', { data }));
}

function sendReady() {
  send(channelMsg.ready());
}

// ---- setup -------------------------------------------------------

type WalletManifestwithMetadata = WalletManifest & {
  metadata: {
    signPageURL: string;
    debug?: boolean;
  };
};

let wallet: NearWalletBase;
let mockWindowOpen: ReturnType<typeof vi.fn>;
let popup: FakePopup;
let mockStorageGet: ReturnType<typeof vi.fn>;
let mockStorageSet: ReturnType<typeof vi.fn>;
let mockStorageRemove: ReturnType<typeof vi.fn>;

const TEST_ACCOUNT_ID = '718c0ad670786cc74ed01f50c063361531b42417f78d04f691b9c8e21923c5d8';
const TEST_SIGN_PAGE_URL = new URL('#privy-sign', 'http://localhost:5173').href;
const TEST_ACCOUNT: Account = {
  accountId: TEST_ACCOUNT_ID,
};
const TEST_SIGNED_ACCOUNT = {
  accountId: TEST_ACCOUNT_ID,
  signedMessage: {
    accountId: TEST_ACCOUNT_ID,
    publicKey: 'ed25519:abc',
    signature: 'sig',
  },
};

beforeAll(async () => {
  popup = makePopup();
  mockWindowOpen = vi.fn().mockReturnValue(popup);
  mockStorageGet = vi.fn();
  mockStorageSet = vi.fn().mockResolvedValue(undefined);
  mockStorageRemove = vi.fn().mockResolvedValue(undefined);

  vi.stubGlobal('selector', {
    ready: (w: NearWalletBase) => {
      wallet = w;
    },
    open: mockWindowOpen,
    location: 'https://example.com/',
    storage: {
      get: mockStorageGet,
      set: mockStorageSet,
      remove: mockStorageRemove,
      keys: vi.fn(),
    },
  });

  await import('@/executor');
});

beforeEach(() => {
  // Fresh popup for next test.
  popup = makePopup();
  mockWindowOpen.mockReturnValue(popup);
  wallet.manifest = {
    metadata: {
      signPageURL: TEST_SIGN_PAGE_URL,
    },
  } as WalletManifestwithMetadata;
});

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

// ---- tests -------------------------------------------------------

describe('registration', () => {
  it('calls window.selector.ready with the wallet on module load', () => {
    expect(wallet).toBeDefined();
  });
});

describe('requestWallet', () => {
  const PARAMS = {
    message: 'hello',
    recipient: 'bob.near',
    nonce: new Uint8Array(32),
  };

  it('opens the sign page popup', () => {
    wallet.signMessage(PARAMS).catch(() => {});
    expect(mockWindowOpen).toHaveBeenCalledWith(TEST_SIGN_PAGE_URL);
  });

  it('posts SIGN_REQUEST to the popup on READY', async () => {
    const promise = wallet.signMessage(PARAMS);
    sendReady();
    await Promise.resolve();

    expect(popup.postMessage).toHaveBeenCalledWith(
      channelMsg.signRequest({ kind: 'signMessage', ...PARAMS }),
    );

    send(channelMsg.error({ message: 'cleanup', type: 'Error' }));
    await promise.catch(() => {});
  });

  it('does not log request or result objects by default', async () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const promise = wallet.signMessage(PARAMS);
    sendReady();
    send(channelMsg.result(TEST_SIGNED_ACCOUNT.signedMessage));

    await promise;

    expect(debug).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('logs request and message objects when manifest debug is enabled', async () => {
    wallet.manifest = {
      metadata: { signPageURL: TEST_SIGN_PAGE_URL, debug: true },
    } as WalletManifestwithMetadata;
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const promise = wallet.signMessage(PARAMS);
    sendReady();
    send(channelMsg.result(TEST_SIGNED_ACCOUNT.signedMessage));

    await promise;

    expect(debug).toHaveBeenCalledWith(
      '[privy-near-connect-executor]',
      'Sending SIGN_REQUEST',
      expect.objectContaining({ kind: 'signMessage' }),
    );
    expect(debug).toHaveBeenCalledWith(
      '[privy-near-connect-executor]',
      'Received message from sign page',
      expect.objectContaining({ type: 'RESULT' }),
    );
  });

  it('resolves with the result from RESULT', async () => {
    const result = { accountId: 'bob.near', publicKey: 'ed25519:abc', signature: 'sig' };
    const promise = wallet.signMessage(PARAMS);
    sendReady();
    send(channelMsg.result(result));
    await expect(promise).resolves.toEqual(result);
  });

  it('rejects with the type and transaction details the sign page sent', async () => {
    const outcome = { status: { SuccessValue: '' } } as unknown as FinalExecutionOutcome;
    const promise = wallet.signMessage(PARAMS);
    sendReady();
    send(
      channelMsg.error({
        type: 'TransactionTimeoutError',
        message: 'timed out',
        payload: { txHash: 'tx', executedOutcomes: [outcome] },
      }),
    );

    const rejection = await promise.catch((e: unknown) => e);
    expect(rejection).toEqual({
      name: 'TransactionTimeoutError',
      type: 'TransactionTimeoutError',
      message: 'timed out',
      payload: { txHash: 'tx', executedOutcomes: [outcome] },
    });
    // near-connect's sandbox forwards the rejection with postMessage, which uses structuredClone.
    expect(structuredClone(rejection)).toEqual(rejection);
  });

  // An older sign page can send anything; these arrive as raw wire data.
  it.each([
    ['a type from an older sign page', { type: 'T', message: 'failed', payload: { txHash: 'tx' } }],
    [
      'an executor-only type',
      { type: 'WindowClosedError', message: 'failed', payload: { txHash: 'tx' } },
    ],
  ])('reports Error, keeping the payload, for %s', async (_, error) => {
    const promise = wallet.signMessage(PARAMS);
    sendReady();
    sendRaw({ source: CHANNEL_SOURCE, type: 'ERROR', error });
    await expect(promise).rejects.toEqual({
      name: 'Error',
      type: 'Error',
      message: 'failed',
      payload: { txHash: 'tx' },
    });
  });

  it('reports a generic Error when the ERROR message has no error', async () => {
    const promise = wallet.signMessage(PARAMS);
    sendReady();
    sendRaw({ source: CHANNEL_SOURCE, type: 'ERROR' });
    await expect(promise).rejects.toEqual({
      name: 'Error',
      type: 'Error',
      message: 'Signing failed',
    });
  });

  it('rejects when popup closes before a result arrives', async () => {
    vi.useFakeTimers();
    const promise = wallet.signMessage(PARAMS);
    popup.close();
    vi.advanceTimersByTime(300);
    await expect(promise).rejects.toEqual({
      message: 'Privy Sign window closed',
      type: 'WindowClosedError',
      name: 'WindowClosedError',
    });
  });

  it('rejects and dispatches popup-blocked when windowIdPromise resolves to null', async () => {
    mockWindowOpen.mockReturnValueOnce(makePopup({ blocked: true }));
    const blocked: Event[] = [];
    window.addEventListener('popup-blocked', (e) => blocked.push(e), { once: true });

    await expect(wallet.signMessage(PARAMS)).rejects.toEqual({
      message: 'Popup blocked by the browser',
      type: 'PopupBlockedError',
      name: 'PopupBlockedError',
    });
    expect(blocked).toHaveLength(1);
  });

  it('rejects and closes the popup when READY never arrives within the timeout', async () => {
    vi.useFakeTimers();
    const promise = wallet.signMessage(PARAMS);

    vi.advanceTimersByTime(30_000);
    await expect(promise).rejects.toEqual({
      type: 'ReadyTimeoutError',
      name: 'ReadyTimeoutError',
      message: 'Timed out waiting for READY message after 30000ms',
    });
    expect(popup.closed).toBe(true);
  });

  it('does not time out when READY arrives before the deadline', async () => {
    vi.useFakeTimers();
    const result = { accountId: 'bob.near', publicKey: 'ed25519:abc', signature: 'sig' };
    const promise = wallet.signMessage(PARAMS);

    sendReady();
    await Promise.resolve();
    send(channelMsg.result(result));

    // Advancing past the READY timeout window must not reject the promise.
    vi.advanceTimersByTime(30_000);
    await expect(promise).resolves.toEqual(result);
  });

  it('ignores unrecognised message types', async () => {
    vi.useFakeTimers();
    const promise = wallet.signMessage(PARAMS);

    send({ type: 'UNKNOWN', data: 'whatever' } as unknown as ChannelMsg);
    vi.advanceTimersByTime(0);
    // UNKNOWN didn't trigger a SIGN_REQUEST to the popup
    expect(popup.postMessage).not.toHaveBeenCalled();

    // Clean up
    sendReady();
    await Promise.resolve();
    send(channelMsg.error({ message: 'cleanup', type: 'Error' }));
    await promise.catch(() => {});
  });
});

describe('payload kind routing', () => {
  it('signIn sends kind: signIn and stores the first account ID', async () => {
    const promise = wallet.signIn();
    sendReady();
    send(channelMsg.result([TEST_ACCOUNT]));
    await Promise.resolve();
    expect(popup.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ kind: 'signIn' }),
      }),
    );
    await expect(promise).resolves.toEqual([TEST_ACCOUNT]);
    expect(mockStorageSet).toHaveBeenCalledWith('privy-near-connect:account-id', TEST_ACCOUNT_ID);
  });

  it('signInAndSignMessage sends kind: signInAndSignMessage and stores the first account ID', async () => {
    const params = {
      messageParams: {
        message: 'hello',
        recipient: 'bob.near',
        nonce: new Uint8Array(32),
      },
    };
    const promise = wallet.signInAndSignMessage(params);
    sendReady();
    send(channelMsg.result([TEST_SIGNED_ACCOUNT] as Account[]));
    await Promise.resolve();
    expect(popup.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ kind: 'signInAndSignMessage', ...params }),
      }),
    );
    await expect(promise).resolves.toEqual([TEST_SIGNED_ACCOUNT]);
    expect(mockStorageSet).toHaveBeenCalledWith('privy-near-connect:account-id', TEST_ACCOUNT_ID);
  });

  it('getAccounts returns the stored account', async () => {
    mockStorageGet.mockResolvedValue(TEST_ACCOUNT_ID);

    await expect(wallet.getAccounts({ network: 'testnet' })).resolves.toEqual([TEST_ACCOUNT]);
    expect(mockStorageGet).toHaveBeenCalledWith('privy-near-connect:account-id');
    expect(mockWindowOpen).not.toHaveBeenCalled();
  });

  it('getAccounts returns an empty array when no account is stored', async () => {
    mockStorageGet.mockResolvedValue('');

    await expect(wallet.getAccounts()).resolves.toEqual([]);
    expect(mockWindowOpen).not.toHaveBeenCalled();
  });

  it('signAndSendTransaction sends kind: signAndSendTransaction', async () => {
    const params = { receiverId: 'contract.near', actions: [] };
    const promise = wallet.signAndSendTransaction(params);
    sendReady();
    await Promise.resolve();
    expect(popup.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ kind: 'signAndSendTransaction' }),
      }),
    );
    send(channelMsg.result({} as FinalExecutionOutcome));
    await promise;
  });

  it('signAndSendTransactions sends kind: signAndSendTransactions', async () => {
    const params = { transactions: [] };
    const promise = wallet.signAndSendTransactions(params);
    sendReady();
    await Promise.resolve();
    expect(popup.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ kind: 'signAndSendTransactions' }),
      }),
    );
    send(channelMsg.result([]));
    await promise;
  });

  it('signDelegateActions sends kind: signDelegateActions', async () => {
    const params = { delegateActions: [] };
    const promise = wallet.signDelegateActions(params);
    sendReady();
    await Promise.resolve();
    expect(popup.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ kind: 'signDelegateActions' }),
      }),
    );
    send(channelMsg.result({ signedDelegateActions: [] }));
    await promise;
  });
});
