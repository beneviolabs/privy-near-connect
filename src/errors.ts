/**
 * The error contract between the executor and dApps. This entry has no side effects, so dApps can
 * import it (unlike `./executor`, which registers the wallet when loaded).
 */

/** Every `type` a wallet call can reject with. Anything unrecognised arrives as `Error`. */
export const SIGNING_FAILURE_TYPES = [
  'NotSignedInError',
  'NoNearWalletError',
  'TransactionTimeoutError',
  'PopupBlockedError',
  'WindowClosedError',
  'ReadyTimeoutError',
  'Error',
] as const;

export type SigningFailureType = (typeof SIGNING_FAILURE_TYPES)[number];

/** Details about the transactions involved in a failure. */
export type SigningFailurePayload = {
  /** Hash of the transaction that failed, including one that timed out and may still land. */
  txHash?: string;
  /** Present only when the failed transaction executed. */
  blockHash?: string;
  /** For batches: outcomes of the transactions that went through before the failure. */
  executedOutcomes?: unknown[];
};

/**
 * What a wallet call rejects with. A plain object, not an `Error`: near-connect copies rejections
 * out of its sandbox with `postMessage`, which drops every custom field of an `Error`.
 * `name` repeats `type` for code that reads `error.name`.
 */
export type SigningFailure = {
  name: SigningFailureType;
  type: SigningFailureType;
  message: string;
  payload?: SigningFailurePayload;
};

/** Narrows a caught value to a {@link SigningFailure}. */
export function isSigningFailure(value: unknown): value is SigningFailure {
  if (typeof value !== 'object' || value === null) return false;
  const { type, message } = value as Record<string, unknown>;
  return isSigningFailureType(type) && typeof message === 'string';
}

/** Builds a {@link SigningFailure}. */
export function signingFailure(
  type: SigningFailureType,
  message: string,
  payload?: SigningFailurePayload,
): SigningFailure {
  return payload ? { name: type, type, message, payload } : { name: type, type, message };
}

/**
 * Turns the error a sign page sent into a {@link SigningFailure}. The sign page may run a different
 * version of this library, so nothing is trusted: an unknown `type` becomes `Error`, and only
 * well-formed payload fields are kept.
 */
export function parseSigningFailure(error: unknown): SigningFailure {
  const fields = (typeof error === 'object' && error !== null ? error : {}) as Record<
    string,
    unknown
  >;
  const type = isSigningFailureType(fields.type) ? fields.type : 'Error';
  const message = typeof fields.message === 'string' ? fields.message : 'Signing failed';
  return signingFailure(type, message, parsePayload(fields.payload));
}

function parsePayload(payload: unknown): SigningFailurePayload | undefined {
  if (typeof payload !== 'object' || payload === null) return undefined;
  const { txHash, blockHash, executedOutcomes } = payload as Record<string, unknown>;
  const parsed: SigningFailurePayload = {
    ...(typeof txHash === 'string' && txHash && { txHash }),
    ...(typeof txHash === 'string' && txHash && typeof blockHash === 'string' && { blockHash }),
    ...(Array.isArray(executedOutcomes) && { executedOutcomes }),
  };
  return Object.keys(parsed).length ? parsed : undefined;
}

function isSigningFailureType(value: unknown): value is SigningFailureType {
  return (SIGNING_FAILURE_TYPES as readonly unknown[]).includes(value);
}
