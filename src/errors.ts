/**
 * Public: what a wallet call rejects with, and the only failure shape dApps see.
 *
 *   sign page ──SignPageFailure──▶ executor ──SigningFailure──▶ dApp
 *              (internal)                    (public)
 *
 * The executor builds a `SigningFailure` from the sign page's internal `SignPageFailure`
 * (`src/sign-page-failure.ts`), or from its own failures (popup blocked, window closed, ready
 * timeout). This entry has no side effects, so dApps can import it (unlike `./executor`, which
 * registers the wallet when loaded).
 */
import type { FinalExecutionOutcome } from '@near-js/types';

/**
 * Every `type` a wallet call can reject with. New types may be added in minor releases, so keep a
 * `default` branch when switching on it.
 *
 * - `NotSignedInError`: the user isn't signed in to Privy on the sign page, or their session
 *   expired. If your sign page is on another site, they sign in there, so handle it like a cancel.
 *   If it's on your own site, sign them in to your app and retry.
 * - `NoNearWalletError`: signed in, but no NEAR wallet is linked.
 * - `TransactionTimeoutError`: the RPC stopped waiting. The transaction may still land: look up
 *   `payload.txHash` before retrying.
 * - `PopupBlockedError`: the browser blocked the sign popup. Retry from a click.
 * - `WindowClosedError`: the user closed or cancelled the popup.
 * - `ReadyTimeoutError`: the sign page never loaded.
 * - `Error`: anything else, such as a failed transaction or a Privy error. Show `message`.
 */
export type SigningFailureType =
  | 'NotSignedInError'
  | 'NoNearWalletError'
  | 'TransactionTimeoutError'
  | 'PopupBlockedError'
  | 'WindowClosedError'
  | 'ReadyTimeoutError'
  | 'Error';

/** Transaction details of a failure. Every field is optional; new ones may be added. */
export type SigningFailurePayload = {
  /** The failed transaction, once it was signed. Present after a timeout, when it may still land. */
  txHash?: string;
  /** Present only if the failed transaction executed. */
  blockHash?: string;
  /**
   * Batches only (`signAndSendTransactions`), whatever the `type`: the outcomes of the transactions
   * that went through before the failure, as a successful call returns them; `[]` if the first
   * one failed. Absent if the batch failed before sending anything, such as a visitor signed out
   * from the start, and for single transactions and message signing.
   */
  executedOutcomes?: FinalExecutionOutcome[];
};

/** What a wallet call rejects with. A plain object, not an `Error`; `name` repeats `type`. */
export type SigningFailure = {
  /** Same as `type`, for code that reads `name` off any error. */
  name: SigningFailureType;
  /** What went wrong. Branch on this. */
  type: SigningFailureType;
  /** A readable description of the failure. */
  message: string;
  /** Transaction details, when there are any. */
  payload?: SigningFailurePayload;
};

/**
 * Tells this wallet's failures apart from other rejections, such as near-connect's own `Error`s,
 * and types them without a cast.
 *
 * @param value - A wallet call's rejection, or any other value.
 * @returns `true` when `value` is a {@link SigningFailure} from this wallet.
 */
export function isSigningFailure(value: unknown): value is SigningFailure {
  if (typeof value !== 'object' || value === null || value instanceof Error) return false;
  const { type, message } = value as Record<string, unknown>;
  return typeof type === 'string' && typeof message === 'string';
}
