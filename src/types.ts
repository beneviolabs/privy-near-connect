import type {
  SignInAndSignMessageParams,
  SignAndSendTransactionsParams,
  SignAndSendTransactionParams,
  SignDelegateActionsParams,
  SignMessageParams,
} from '@hot-labs/near-connect';
import type { FinalExecutionOutcome } from '@near-js/types';
import type {
  Account,
  AccountWithSignedMessage,
  SignInParams,
  SignedMessage,
  SignDelegateActionsResponse,
} from '@hot-labs/near-connect/build/types/index.js';
import type { RpcOptions } from '@/signing/account';
import type { PrivyNearWallet } from '@/signing/signer';

export type {
  SignInAndSignMessageParams,
  SignAndSendTransactionsParams,
  SignAndSendTransactionParams,
  SignDelegateActionsParams,
  SignMessageParams,
} from '@hot-labs/near-connect';
export type { FinalExecutionOutcome } from '@near-js/types';
export type {
  Account,
  Network,
  SignedMessage,
  SignInParams,
  SignDelegateActionsResponse,
} from '@hot-labs/near-connect/build/types/index.js';

/**
 * Union of all payload types that can arrive via `SIGN_REQUEST`.
 *
 * Each variant carries a `kind` discriminator matching the corresponding
 * {@link NearWalletBase} method name and is intersected with the exact
 * parameter type that method expects.
 *
 * For payload kinds that include an optional `network` field, that value
 * determines whether signing uses `testnet` or `mainnet`. If `network` is
 * omitted, signing defaults to `mainnet`.
 */
export type SigningPayload =
  | ({ kind: 'signIn' } & SignInParams)
  | ({ kind: 'signInAndSignMessage' } & SignInAndSignMessageParams)
  | ({ kind: 'signMessage' } & SignMessageParams)
  | ({ kind: 'signAndSendTransaction' } & SignAndSendTransactionParams)
  | ({ kind: 'signAndSendTransactions' } & SignAndSendTransactionsParams)
  | ({ kind: 'signDelegateActions' } & SignDelegateActionsParams);

/** Union of all result types that can be returned by a signer. */
export type SigningResult =
  | SignedMessage
  | SignDelegateActionsResponse
  | FinalExecutionOutcome
  | FinalExecutionOutcome[]
  | Account[]
  | AccountWithSignedMessage[]
  | void;

/** Structured error returned by the sign page when signing fails. */
export type SigningError = {
  message: string;
  type?: string;
  /**
   * Extra details for richer failures. For transactions: `txHash` of the transaction that failed,
   * `blockHash` only when it executed, and for batches `executedOutcomes`, the outcomes of the ones
   * that went through.
   */
  payload?: unknown;
};

/**
 * What a dApp's wallet call rejects with. A plain object, not an `Error`, so every field survives
 * near-connect's sandbox. Branch on `type`; `name` repeats it for code that reads `error.name`.
 */
export type SigningFailure = {
  name: string;
  type: string;
  message: string;
  payload?: unknown;
};

/** Identifies all messages originating from this library. */
export const CHANNEL_SOURCE = 'privy-near-connect' as const;

/** Union of all message types exchanged between the executor and the sign page. */
export type ChannelMsg = { source: typeof CHANNEL_SOURCE } & (
  | { type: 'READY' }
  | { type: 'SIGN_REQUEST'; payload: SigningPayload }
  | { type: 'RESULT'; result: SigningResult }
  | { type: 'ERROR'; error: SigningError }
);

/** Constructors for {@link ChannelMsg} variants. Each stamps `source` automatically. */
export const channelMsg = {
  /**
   * Builds a `READY` message.
   * @returns A `READY` message.
   */
  ready: (): ChannelMsg => ({ source: CHANNEL_SOURCE, type: 'READY' }),
  /**
   * Builds a `SIGN_REQUEST` message.
   * @param payload - Signing payload.
   * @returns A `SIGN_REQUEST` message.
   */
  signRequest: (payload: SigningPayload): ChannelMsg => ({
    source: CHANNEL_SOURCE,
    type: 'SIGN_REQUEST',
    payload,
  }),
  /**
   * Builds a `RESULT` message.
   * @param result - Signing result.
   * @returns A `RESULT` message.
   */
  result: (result: SigningResult): ChannelMsg => ({
    source: CHANNEL_SOURCE,
    type: 'RESULT',
    result,
  }),
  /**
   * Builds an `ERROR` message.
   * @param error - Structured signing error.
   * @returns An `ERROR` message.
   */
  error: (error: SigningError): ChannelMsg => ({
    source: CHANNEL_SOURCE,
    type: 'ERROR',
    error,
  }),
};

/** Options for configuring signing page handshake behavior. */
export type SignPageOptions = {
  /** Milliseconds to wait for `SIGN_REQUEST` before rejecting. */
  timeout?: number;
  /** Origins from which a `SIGN_REQUEST` is accepted. Pass `'dangerouslyAllowAllOrigins'` to explicitly allow any origin (e.g. for general-purpose wallets). */
  allowedOrigins: string[] | 'dangerouslyAllowAllOrigins';
  /** Enables detailed popup, signing, and account diagnostics. Defaults to `false`. */
  debug?: boolean;
  /** Privy NEAR wallet to use during signing. If omitted, the wallet is fetched from `privy.user.get()` during signing. */
  wallet?: PrivyNearWallet;
  /** RPC connection options for signing payloads. Defaults to the public RPC for the payload's `network` value, or `mainnet` when `network` is omitted. */
  rpcOptions?: RpcOptions;
  /** Aborts the handshake when triggered, removing the `SIGN_REQUEST` listener and rejecting any pending wait. Pass a component's unmount signal to avoid leaking listeners across re-mounts. */
  signal?: AbortSignal;
};

/** Session returned by `initSigningPage` after receiving a signing payload. */
export type SignPageSession = {
  /** Payload received from the opener via `SIGN_REQUEST`. */
  payload: SigningPayload;
  /** Origin of the window that sent `SIGN_REQUEST`. Useful for showing the requesting app to the user. */
  targetOrigin: string;
  /** Signs the payload using Privy and posts the result to the opener. */
  sign: () => Promise<void>;
  /** Reports `error` to the opener without signing, then closes the popup. */
  reject: (error: Error) => void;
};
