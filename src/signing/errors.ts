import { TransactionTimeoutError } from 'near-api-js/rpc-errors';

import {
  parseSignPageFailure,
  type SignPageFailure,
  type SignPageFailureType,
} from '@/sign-page-failure';

/** Thrown when `sign` is called after the opener window is no longer available. */
export class WindowOpenerClosedError extends Error {
  constructor() {
    super('window.opener is gone — cannot post RESULT');
    this.name = 'WindowOpenerClosedError';
  }
}

// Errors whose `name` the dApp receives as `type` set it with `satisfies SignPageFailureType`, so
// renaming one without updating the list in `@/sign-page-failure` fails to compile.

/** Thrown when the current Privy user has no linked NEAR wallet available for signing. */
export class NoNearWalletError extends Error {
  constructor() {
    super('No linked Privy NEAR wallet found for this user');
    this.name = 'NoNearWalletError' satisfies SignPageFailureType;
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
    this.name = 'NotSignedInError' satisfies SignPageFailureType;
  }
}

// Privy error codes that mean "no usable session": `user.get()` throws the first,
// `embeddedWallet.signWithUserSigner` the second. A test fails if Privy starts reusing the second.
const PRIVY_SIGNED_OUT_CODES = ['missing_or_invalid_token', 'user_signer_sign_error'];

/**
 * Returns `true` when an error thrown by Privy means the visitor has no usable session.
 * Matches on `code`: the two errors are different classes, and Privy's messages are user-facing text.
 *
 * @param error - Anything a Privy call threw.
 * @returns `true` when the visitor needs to sign in again.
 */
export function isPrivySignedOutError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && PRIVY_SIGNED_OUT_CODES.includes(code);
}

/**
 * Converts anything thrown during signing into the `SignPageFailure` sent to the executor, which
 * passes it on to the dApp.
 *
 * `type` is one of a few values a dApp can act on; every other failure is `Error`, and `message`
 * says what went wrong. Upstream names (near-api-js, Privy) are deliberately not forwarded: they
 * change between versions, and a dApp handles them all the same way.
 * Transaction details attached by `AccountWithPrivySigner` go in `payload` so the dApp can check
 * what reached the chain.
 */
export function toSignPageFailure(thrown: unknown): SignPageFailure {
  const { name, message } = (thrown ?? {}) as { name?: unknown; message?: unknown };
  // Our own errors set `name` explicitly; near-api-js class names can be minified away.
  const type =
    thrown instanceof TransactionTimeoutError
      ? ('TransactionTimeoutError' satisfies SignPageFailureType)
      : name;
  return parseSignPageFailure({
    type,
    message: typeof message === 'string' && message ? message : String(thrown),
    payload: thrown,
  });
}
