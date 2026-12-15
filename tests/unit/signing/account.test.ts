// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { rawSign } from '@privy-io/js-sdk-core';
import type Privy from '@privy-io/js-sdk-core';
import type { SignInAndSignMessageParams, SignMessageParams } from '@hot-labs/near-connect';
import { KeyPairEd25519, keyToImplicitAddress } from '@near-js/crypto';
import { Account, Signer } from 'near-api-js';
import { InvalidNonceError, TransactionTimeoutError } from 'near-api-js/rpc-errors';
import { base58 } from '@scure/base';

import {
  AccountWithPrivySigner,
  PrivySigner,
  createProvider,
  type PrivyConfig,
} from '@/signing/account';
import type { PrivyNearWallet } from '@/signing/signer';
import { publicKeyFromImplicit } from '@/signing/utils';

vi.mock('@privy-io/js-sdk-core', async () => {
  const actual = await vi.importActual('@privy-io/js-sdk-core');
  return {
    ...actual,
    rawSign: vi.fn(),
  };
});

const TEST_WALLET_ADDRESS = '718c0ad670786cc74ed01f50c063361531b42417f78d04f691b9c8e21923c5d8';
const TEST_WALLET_ID = 'wallet-id';
const TEST_MESSAGE_PARAMS: SignMessageParams = {
  message: 'hello',
  recipient: 'bob.near',
  nonce: new Uint8Array(32),
};
const TEST_SIGN_IN_AND_SIGN_MESSAGE_PARAMS: SignInAndSignMessageParams = {
  messageParams: TEST_MESSAGE_PARAMS,
};
const TEST_MESSAGE_HASH = '0xade28275749cd3c9891ba4f07f972662b1dbfd124767d94cc7cd45b3ffead154';

function mockPrivy(): Privy {
  return {
    embeddedWallet: { signWithUserSigner: vi.fn() },
  } as unknown as Privy;
}

function makeConfig(walletAddress = TEST_WALLET_ADDRESS): PrivyConfig {
  return {
    privyClient: mockPrivy(),
    wallet: {
      type: 'wallet',
      chain_type: 'near',
      id: TEST_WALLET_ID,
      address: walletAddress,
    } as PrivyNearWallet,
  };
}

describe('PrivySigner', () => {
  describe('getPublicKey()', () => {
    it('returns an ed25519 public key derived from the wallet address', async () => {
      const signer = new PrivySigner(makeConfig());
      const key = await signer.getPublicKey();
      expect(key.toString()).toMatch(/^ed25519:/);
    });
  });

  describe('signHash()', () => {
    it('calls rawSign with the hash and returns signature bytes', async () => {
      vi.mocked(rawSign).mockResolvedValue({
        data: { encoding: 'hex', signature: `0x${'ab'.repeat(64)}` },
        method: 'raw_sign',
      } as never);

      const signer = new PrivySigner(makeConfig());
      const result = await signer.signHash(`0x${'aa'.repeat(32)}`);

      const [, , input] = vi.mocked(rawSign).mock.calls[0]!;
      expect(input).toMatchObject({
        wallet_id: TEST_WALLET_ID,
        params: { hash: `0x${'aa'.repeat(32)}` },
      });
      expect(result).toBeInstanceOf(Uint8Array);
      expect(result).toHaveLength(64);
    });

    it('propagates rawSign errors', async () => {
      vi.mocked(rawSign).mockRejectedValue(new Error('rawSign failed'));
      const signer = new PrivySigner(makeConfig());
      await expect(signer.signHash(`0x${'aa'.repeat(32)}`)).rejects.toThrow('rawSign failed');
    });
  });
});

describe('ncSignMessage()', () => {
  beforeEach(() => vi.clearAllMocks());

  it('serializes the NEP-413 fixture into the expected hash', async () => {
    vi.mocked(rawSign).mockResolvedValue({
      data: { signature: '0x010203' },
      method: 'raw_sign',
    } as never);

    const walletAddress = keyToImplicitAddress(KeyPairEd25519.fromRandom().publicKey);
    const account = new AccountWithPrivySigner(makeConfig(walletAddress), createProvider());
    await account.ncSignMessage(TEST_MESSAGE_PARAMS);

    const [, , input] = vi.mocked(rawSign).mock.calls[0]!;
    expect(input).toMatchObject({ wallet_id: TEST_WALLET_ID, params: { hash: TEST_MESSAGE_HASH } });
  });

  it('maps raw-sign output into SignedMessage fields', async () => {
    vi.mocked(rawSign).mockResolvedValue({
      data: { signature: '0x010203' },
      method: 'raw_sign',
    } as never);

    const walletAddress = keyToImplicitAddress(KeyPairEd25519.fromRandom().publicKey);
    const account = new AccountWithPrivySigner(makeConfig(walletAddress), createProvider());
    const result = await account.ncSignMessage(TEST_MESSAGE_PARAMS);

    expect(result).toEqual({
      accountId: walletAddress,
      publicKey: publicKeyFromImplicit(walletAddress).toString(),
      signature: 'AQID',
    });
  });

  it('propagates rawSign errors', async () => {
    vi.mocked(rawSign).mockRejectedValue(new Error('rawSign failed'));
    const account = new AccountWithPrivySigner(makeConfig(), createProvider());

    await expect(account.ncSignMessage(TEST_MESSAGE_PARAMS)).rejects.toThrow('rawSign failed');
  });
});

describe('ncSignIn()', () => {
  it('returns the implicit account info for the configured wallet', async () => {
    const account = new AccountWithPrivySigner(makeConfig(), createProvider());
    const result = await account.ncSignIn();

    expect(result).toEqual([
      {
        accountId: TEST_WALLET_ADDRESS,
        publicKey: publicKeyFromImplicit(TEST_WALLET_ADDRESS).toString(),
      },
    ]);
  });

  it('adds a function-call access key before returning when addFunctionCallKey is provided', async () => {
    const addKey = vi
      .spyOn(AccountWithPrivySigner.prototype, 'addFunctionCallAccessKey')
      .mockResolvedValue({} as never);
    const account = new AccountWithPrivySigner(makeConfig(), createProvider());

    const result = await account.ncSignIn({
      addFunctionCallKey: {
        contractId: 'guest-book.near',
        publicKey: 'ed25519:11111111111111111111111111111111',
        allowMethods: { anyMethod: false, methodNames: ['add_message'] },
        gasAllowance: { kind: 'limited', amount: '250000000000000000000000' },
      },
    });

    expect(addKey).toHaveBeenCalledWith({
      contractId: 'guest-book.near',
      publicKey: 'ed25519:11111111111111111111111111111111',
      methodNames: ['add_message'],
      allowance: BigInt('250000000000000000000000'),
    });
    expect(result).toEqual([
      {
        accountId: TEST_WALLET_ADDRESS,
        publicKey: 'ed25519:11111111111111111111111111111111',
      },
    ]);

    addKey.mockRestore();
  });
});

describe('ncSignInAndSignMessage()', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns the signed-in account with a signed message', async () => {
    vi.mocked(rawSign).mockResolvedValue({
      data: { signature: '0x010203' },
      method: 'raw_sign',
    } as never);

    const walletAddress = keyToImplicitAddress(KeyPairEd25519.fromRandom().publicKey);
    const account = new AccountWithPrivySigner(makeConfig(walletAddress), createProvider());
    const result = await account.ncSignInAndSignMessage(TEST_SIGN_IN_AND_SIGN_MESSAGE_PARAMS);

    expect(result).toEqual([
      {
        accountId: walletAddress,
        publicKey: publicKeyFromImplicit(walletAddress).toString(),
        signedMessage: {
          accountId: walletAddress,
          publicKey: publicKeyFromImplicit(walletAddress).toString(),
          signature: 'AQID',
        },
      },
    ]);
  });
});

describe('createProvider()', () => {
  it('sends the configured headers with RPC requests', async () => {
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const fetch = vi.fn(async () => Response.json({ jsonrpc: '2.0', id: '1', result: {} }));
    vi.stubGlobal('fetch', fetch);

    await createProvider('testnet', {
      url: 'https://rpc.example',
      headers: { 'x-api-key': 'k' },
    }).sendJsonRpc('status', {});

    expect(fetch).toHaveBeenCalledWith(
      'https://rpc.example',
      expect.objectContaining({ headers: expect.objectContaining({ 'x-api-key': 'k' }) }),
    );
  });
});

describe('signAndSendTransaction()', () => {
  it('gets TransactionTimeoutError from the RPC’s real timeout response', async () => {
    // The tests below throw TransactionTimeoutError themselves; this pins how near-api-js produces it.
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          jsonrpc: '2.0',
          id: '1',
          error: {
            name: 'HANDLER_ERROR',
            cause: { name: 'TIMEOUT_ERROR', info: {} },
            code: -32000,
            message: 'Server error',
            data: 'Timeout',
          },
        }),
      ),
    );

    await expect(createProvider('testnet').sendJsonRpc('send_tx', {})).rejects.toBeInstanceOf(
      TransactionTimeoutError,
    );
  });

  const TX = { receiverId: 'bob.near', actions: [] };
  const hash = (n: number) => base58.encode(new Uint8Array(32).fill(n));

  // Stands in for near-api-js signing a transaction whose hash is `hash(n)`.
  async function signAs(account: AccountWithPrivySigner, n: number) {
    vi.spyOn(Signer.prototype, 'signTransaction').mockResolvedValueOnce({
      txHash: new Uint8Array(32).fill(n),
      signedTransaction: {},
    } as never);
    await account.privySigner.signTransaction({} as never);
  }

  it('stops retrying a nonce error that never clears', async () => {
    const account = new AccountWithPrivySigner(makeConfig(), createProvider());
    vi.spyOn(account, 'createSignedTransaction').mockResolvedValue({
      transaction: { publicKey: {}, nonceIndex: 0 },
    } as never);
    vi.spyOn(
      (account as unknown as { nonceManager: { invalidate: () => Promise<void> } }).nonceManager,
      'invalidate',
    ).mockResolvedValue(undefined as never);
    const send = vi
      .spyOn(account.provider, 'sendTransactionUntil')
      .mockRejectedValue(Object.create(InvalidNonceError.prototype));

    await expect(account.signAndSendTransaction(TX)).rejects.toBeInstanceOf(InvalidNonceError);
    expect(send).toHaveBeenCalledTimes(11); // the first try plus near-api-js's 10 retries
  });

  it('attaches the signed transaction hash when sending times out', async () => {
    const account = new AccountWithPrivySigner(makeConfig(), createProvider());
    vi.spyOn(Account.prototype, 'signAndSendTransaction').mockImplementationOnce(async () => {
      await signAs(account, 1);
      throw new TransactionTimeoutError();
    });

    await expect(account.signAndSendTransaction(TX)).rejects.toMatchObject({ txHash: hash(1) });
  });

  it('does not report an earlier transaction’s hash when this one failed before signing', async () => {
    const account = new AccountWithPrivySigner(makeConfig(), createProvider());
    vi.spyOn(Account.prototype, 'signAndSendTransaction')
      .mockImplementationOnce(async () => {
        await signAs(account, 1);
        return {} as never;
      })
      .mockRejectedValueOnce(new Error('access key lookup failed'));

    await account.signAndSendTransaction(TX);
    const error = await account.signAndSendTransaction(TX).catch((e: unknown) => e);

    expect(error).not.toHaveProperty('txHash');
  });

  it('reports the hash of the latest attempt when near-api-js retries after a nonce error', async () => {
    const account = new AccountWithPrivySigner(makeConfig(), createProvider());
    vi.spyOn(Account.prototype, 'signAndSendTransaction')
      .mockImplementationOnce(async function (this: AccountWithPrivySigner) {
        await signAs(this, 1);
        // near-api-js retries through `this`, which re-enters the override.
        return this.signAndSendTransaction(TX);
      })
      .mockImplementationOnce(async function (this: AccountWithPrivySigner) {
        await signAs(this, 2);
        throw new TransactionTimeoutError();
      });

    await expect(account.signAndSendTransaction(TX)).rejects.toMatchObject({ txHash: hash(2) });
  });

  it('keeps the hash near-api-js already attached', async () => {
    const account = new AccountWithPrivySigner(makeConfig(), createProvider());
    vi.spyOn(Account.prototype, 'signAndSendTransaction').mockImplementationOnce(async () => {
      await signAs(account, 1);
      throw Object.assign(new Error('failed'), { txHash: 'executed-hash' });
    });

    await expect(account.signAndSendTransaction(TX)).rejects.toMatchObject({
      txHash: 'executed-hash',
    });
  });

  it('passes the converted actions to near-api-js', async () => {
    const account = new AccountWithPrivySigner(makeConfig(), createProvider());
    const send = vi
      .spyOn(Account.prototype, 'signAndSendTransaction')
      .mockResolvedValueOnce({} as never);

    await account.signAndSendTransaction({
      receiverId: 'bob.near',
      actions: [{ type: 'Transfer', params: { deposit: '1' } }],
    });

    expect(send).toHaveBeenCalledWith({
      receiverId: 'bob.near',
      actions: [expect.objectContaining({ transfer: expect.anything() })],
    });
  });
});

describe('signAndSendTransactions()', () => {
  const TXS = [
    { receiverId: 'a.near', actions: [] },
    { receiverId: 'b.near', actions: [] },
    { receiverId: 'c.near', actions: [] },
  ];

  it('sends transactions one at a time, in order', async () => {
    const account = new AccountWithPrivySigner(makeConfig(), createProvider());
    const order: string[] = [];
    let inFlight = 0;
    vi.spyOn(account, 'signAndSendTransaction').mockImplementation(async ({ receiverId }) => {
      expect(inFlight).toBe(0);
      inFlight++;
      await Promise.resolve();
      order.push(receiverId);
      inFlight--;
      return { receiverId } as never;
    });

    const results = await account.signAndSendTransactions({ transactions: TXS });

    expect(order).toEqual(['a.near', 'b.near', 'c.near']);
    expect(results).toEqual([
      { receiverId: 'a.near' },
      { receiverId: 'b.near' },
      { receiverId: 'c.near' },
    ]);
  });

  it('stops at the first failure and reports the outcomes that executed', async () => {
    const account = new AccountWithPrivySigner(makeConfig(), createProvider());
    const send = vi
      .spyOn(account, 'signAndSendTransaction')
      .mockResolvedValueOnce({ receiverId: 'a.near' } as never)
      .mockRejectedValueOnce(new Error('b failed'));

    await expect(account.signAndSendTransactions({ transactions: TXS })).rejects.toMatchObject({
      message: 'b failed',
      executedOutcomes: [{ receiverId: 'a.near' }],
    });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('reports an empty executedOutcomes list when the first transaction fails', async () => {
    const account = new AccountWithPrivySigner(makeConfig(), createProvider());
    vi.spyOn(account, 'signAndSendTransaction').mockRejectedValueOnce(new Error('a failed'));

    await expect(account.signAndSendTransactions({ transactions: TXS })).rejects.toMatchObject({
      executedOutcomes: [],
    });
  });

  it('rethrows a non-object failure untouched', async () => {
    const account = new AccountWithPrivySigner(makeConfig(), createProvider());
    vi.spyOn(account, 'signAndSendTransaction').mockRejectedValueOnce('boom');

    await expect(account.signAndSendTransactions({ transactions: TXS })).rejects.toBe('boom');
  });
});
