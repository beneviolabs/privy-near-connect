import { TransactionTimeoutError } from 'near-api-js/rpc-errors';

import type { SignPageErrorType } from '@/errors';
import { parseSigningError } from '@/signing-error';
import type { SigningError } from '@/types';

/** Thrown when `sign` is called after the opener window is no longer available. */
export class WindowOpenerClosedError extends Error {
  constructor() {
    super('window.opener is gone — cannot post RESULT');
    this.name = 'WindowOpenerClosedError';
  }
}

/** Thrown when the current Privy user has no linked NEAR wallet available for signing. */
export class NoNearWalletError extends Error {
  constructor() {
    super('No linked Privy NEAR wallet found for this user');
    this.name = 'NoNearWalletError';
  }
}

/** Thrown when `sign` is called with a payload type that this signer does not support. */
export class UnsupportedSigningPayloadError extends Error {
  constructor() {
    super(
      'Only messages, transaction and delegate action signing payloads are supported by this signer',
    );
    this.name = 'UnsupportedSigningPayloadError';
  }
}

/** Thrown when signing needs a Privy session but the visitor is not signed in (or the session expired). */
export class NotSignedInError extends Error {
  constructor() {
    super('User is not signed in to Privy');
    this.name = 'NotSignedInError';
  }
}

// Privy error codes that mean "no usable session": `user.get()` throws the first,
// `embeddedWallet.signWithUserSigner` the second. A test fails if Privy starts reusing the second.
const PRIVY_SIGNED_OUT_CODES = ['missing_or_invalid_token', 'user_signer_sign_error'];

/**
 * Returns `true` when an error thrown by Privy means the visitor has no usable session.
 * Matches on `code`: the two errors are different classes, and Privy's messages are user-facing text.
 */
export function isPrivySignedOutError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && PRIVY_SIGNED_OUT_CODES.includes(code);
}

/**
 * Converts anything thrown during signing into the error sent to the dApp.
 *
 * `type` is one of a few values a dApp can act on; every other failure is `Error`, and `message`
 * says what went wrong. Upstream names (near-api-js, Privy) are deliberately not forwarded: they
 * change between versions, and a dApp handles them all the same way.
 * Transaction details attached by `AccountWithPrivySigner` go in `payload` so the dApp can check
 * what reached the chain.
 */
export function toSigningError(thrown: unknown): SigningError {
  const type: SignPageErrorType =
    thrown instanceof NotSignedInError
      ? 'NotSignedInError'
      : thrown instanceof NoNearWalletError
        ? 'NoNearWalletError'
        : thrown instanceof TransactionTimeoutError
          ? 'TransactionTimeoutError'
          : 'Error';
  const raw = (thrown as { message?: unknown } | null)?.message;
  const message = typeof raw === 'string' && raw ? raw : String(thrown);
  return parseSigningError({ type, message, payload: thrown });
}
