import type Privy from '@privy-io/js-sdk-core';
import type { SigningFailurePayload } from '@/errors';

import {
  isPrivySignedOutError,
  NoNearWalletError,
  NotSignedInError,
  toSignPageFailure,
  UnsupportedSigningPayloadError,
  WindowOpenerClosedError,
} from '@/signing/errors';
import { createProvider, AccountWithPrivySigner } from '@/signing/account';
import type { PrivyConfig, RpcOptions } from '@/signing/account';
import { channelMsg } from '@/types';
import type { SigningPayload, SigningResult } from '@/types';
import { createLogger, LOG_PREFIX, type Logger } from '@/log';

export type { RpcOptions } from '@/signing/account';

/**
 * A NEAR wallet from the Privy user's `linked_accounts`. Typed by the fields this package reads, so
 * it works with any Privy version's account type without depending on Privy's types package.
 */
export type PrivyNearWallet = {
  type: 'wallet';
  chain_type: 'near';
  /** Privy wallet ID. */
  id: string;
  /** Implicit account address (hex-encoded public key). */
  address: string;
};

/**
 * Narrows an unknown linked account to a Privy-managed NEAR wallet.
 *
 * @param account - Linked account metadata to validate.
 * @returns `true` when the account is a wallet on the NEAR chain with the expected identifiers.
 */
export function isPrivyNearWallet(account: unknown): account is PrivyNearWallet {
  if (typeof account !== 'object' || account === null) return false;

  const typedAccount = account as {
    type?: unknown;
    chain_type?: unknown;
    id?: unknown;
    address?: unknown;
  };

  return (
    typedAccount.type === 'wallet' &&
    typedAccount.chain_type === 'near' &&
    typeof typedAccount.id === 'string' &&
    typeof typedAccount.address === 'string'
  );
}

async function getUserNearWallet(privy: Privy, logger: Logger): Promise<PrivyNearWallet> {
  const { user } = await privy.user.get();
  logger.debug('User linked accounts fetched', { accounts: user.linked_accounts });
  for (const account of user.linked_accounts) {
    if (isPrivyNearWallet(account)) return account;
  }

  throw new NoNearWalletError();
}

/**
 * Builds a signer callback for a received signing payload.
 *
 * @param target - postMessage target origin for opener communication.
 * @param privy - Initialized Privy client used for embedded-wallet signing.
 * @param payload - Payload received from opener via `SIGN_REQUEST`.
 * @param wallet - Optional preselected Privy NEAR wallet metadata. When omitted, the wallet is fetched from `privy.user.get()` during signing.
 * @param rpcOptions - Optional RPC connection options forwarded to transaction signing.
 * @returns An async signer callback that signs the payload, posts either `RESULT` or `ERROR`, and closes the popup when finished.
 * @throws {@link WindowOpenerClosedError} If `window.opener` is no longer available when the returned signer runs.
 * @throws {@link UnsupportedSigningPayloadError} If the payload is not a supported signer request.
 * @throws {@link NoNearWalletError} If no linked NEAR wallet is available and no `wallet` was provided.
 * @throws {@link NotSignedInError} If the visitor has no Privy session, or it expired before signing.
 * @throws {@link PrivyApiError} This comes from the Privy lib and is thrown if an error occurs during API calls.
 */
export function buildSignFn(
  target: string,
  privy: Privy,
  payload: SigningPayload,
  wallet?: PrivyNearWallet,
  rpcOptions?: RpcOptions,
  debug = false,
): () => Promise<void> {
  const logger = createLogger(LOG_PREFIX, debug);

  return async () => {
    try {
      logger.debug('→ sign() start', { target, kind: payload.kind });
      if (!window.opener) throw new WindowOpenerClosedError();

      if (typeof payload !== 'object' || payload === null || !('kind' in payload)) {
        throw new UnsupportedSigningPayloadError();
      }

      const walletToUse = wallet ?? (await getUserNearWallet(privy, logger));
      const walletConfig: PrivyConfig = {
        privyClient: privy,
        wallet: walletToUse,
        logger,
      };
      const network = 'network' in payload ? payload.network : undefined;
      const account = new AccountWithPrivySigner(
        walletConfig,
        createProvider(network, rpcOptions, logger),
      );

      let result: SigningResult;
      switch (payload.kind) {
        case 'signIn':
          result = await account.ncSignIn(payload);
          break;
        case 'signInAndSignMessage':
          result = await account.ncSignInAndSignMessage(payload);
          break;
        case 'signMessage':
          result = await account.ncSignMessage(payload);
          break;
        case 'signAndSendTransaction':
          result = (await account.signAndSendTransaction(payload)) as unknown as SigningResult;
          break;
        case 'signAndSendTransactions':
          result = (await account.signAndSendTransactions(payload)) as unknown as SigningResult;
          break;
        case 'signDelegateActions':
          result = await account.ncSignDelegateActions(payload);
          break;
        default:
          throw new UnsupportedSigningPayloadError();
      }

      const resultMsg = channelMsg.result(result);
      logger.debug('→ RESULT posted', resultMsg);
      window.opener.postMessage(resultMsg, target);
    } catch (error) {
      // Keep the batch's executed outcomes: they say what went through before the sign-out.
      // No txHash to keep: a sign-out fails the signing itself, so nothing was signed.
      const reportedError = isPrivySignedOutError(error)
        ? Object.assign(new NotSignedInError(), {
            executedOutcomes: (error as SigningFailurePayload).executedOutcomes,
          })
        : error;
      postSignPageFailure(target, reportedError, logger);
      throw reportedError;
    } finally {
      window.close();
    }
  };
}

/** Builds a callback that reports `error` to the opener without signing, then closes the popup. */
export function buildRejectFn(target: string, debug = false): (error: unknown) => void {
  const logger = createLogger(LOG_PREFIX, debug);
  return (error) => {
    postSignPageFailure(target, error, logger);
    window.close();
  };
}

function postSignPageFailure(target: string, error: unknown, logger: Logger) {
  if (!window.opener) return;

  const errorMsg = channelMsg.error(toSignPageFailure(error));

  logger.debug('→ ERROR posted', errorMsg, 'from', error);
  window.opener.postMessage(errorMsg, target);
}
