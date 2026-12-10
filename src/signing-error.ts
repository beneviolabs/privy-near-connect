import type { SigningFailure, SigningFailureType } from '@/errors';
import type { SigningError } from '@/types';

// The only types a sign page may send, each the `name` of the error it stands for. The executor's
// own types (popup blocked, window closed, ready timeout) are never valid on the wire.
const SIGN_PAGE_ERROR_TYPES = [
  'NotSignedInError',
  'NoNearWalletError',
  'TransactionTimeoutError',
  'Error',
] as const;

export type SignPageErrorType = (typeof SIGN_PAGE_ERROR_TYPES)[number];

/**
 * Turns any value into a valid sign-page error. The sign page builds its error through this before
 * sending, and the executor runs it again on what arrives, because the sign page may run another
 * version of this library. Each field is checked on its own, so an unknown `type` keeps its payload.
 */
export function parseSigningError(raw: unknown): SigningError {
  const { type, message, payload } = fields(raw);
  const details = fields(payload);
  const txHash = nonEmptyString(details.txHash);
  // Only executed transactions have a block hash; without a txHash it would be a lookup's block.
  const blockHash = txHash && nonEmptyString(details.blockHash);
  const { executedOutcomes } = details;

  const parsed: SigningError['payload'] = {
    ...(txHash && { txHash }),
    ...(blockHash && { blockHash }),
    // Items are near-api-js outcomes from the sign page; only the array itself is checked.
    ...(Array.isArray(executedOutcomes) && { executedOutcomes }),
  };
  return {
    type: (SIGN_PAGE_ERROR_TYPES as readonly unknown[]).includes(type)
      ? (type as SignPageErrorType)
      : 'Error',
    message: nonEmptyString(message) ?? 'Signing failed',
    ...(Object.keys(parsed).length && { payload: parsed }),
  };
}

/**
 * Builds what a wallet call rejects with: a plain object, because near-connect copies rejections
 * out of its sandbox with `postMessage`, which drops every custom field of an `Error`.
 */
export function signingFailure(
  type: SigningFailureType,
  message: string,
  payload?: SigningError['payload'],
): SigningFailure {
  return { name: type, type, message, ...(payload && { payload }) };
}

function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}
