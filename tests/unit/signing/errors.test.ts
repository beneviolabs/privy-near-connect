import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { TransactionTimeoutError } from 'near-api-js/rpc-errors';

import {
  isPrivySignedOutError,
  NoNearWalletError,
  NotSignedInError,
  toSignPageFailure,
} from '@/signing/errors';

const withName = <T extends Error>(error: T, name: string) =>
  Object.defineProperty(error, 'name', { value: name });

describe('isPrivySignedOutError()', () => {
  it.each([
    ['user.get() with no session', { code: 'missing_or_invalid_token' }],
    ['signing with an expired session', { code: 'user_signer_sign_error' }],
  ])('recognises %s', (_, error) => {
    expect(isPrivySignedOutError(Object.assign(new Error('x'), error))).toBe(true);
  });

  it.each([
    ['another Privy code', Object.assign(new Error('x'), { code: 'too_many_requests' })],
    ['a non-string code', Object.assign(new Error('x'), { code: 401 })],
    ['an error without a code', new Error('missing_or_invalid_token')],
    ['null', null],
    ['undefined', undefined],
    ['a string', 'missing_or_invalid_token'],
  ])('ignores %s', (_, error) => {
    expect(isPrivySignedOutError(error)).toBe(false);
  });
});

describe('Privy signed-out codes', () => {
  // isPrivySignedOutError treats user_signer_sign_error as "not signed in". That is only safe while
  // Privy uses the code in one place, its "must be logged in" check; this fails if an upgrade reuses it.
  it('user_signer_sign_error appears only once in the Privy SDK', () => {
    // Search every file next to the entry: some Privy versions split the SDK into chunks.
    const dir = dirname(createRequire(import.meta.url).resolve('@privy-io/js-sdk-core'));
    const uses = readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.c?js$/.test(file))
      .flatMap((file) =>
        readFileSync(join(dir, file), 'utf8').split('user_signer_sign_error').slice(1),
      );
    expect(uses).toHaveLength(1);
  });
});

describe('toSignPageFailure() type', () => {
  it.each([
    ['NotSignedInError', new NotSignedInError(), 'NotSignedInError'],
    ['NoNearWalletError', new NoNearWalletError(), 'NoNearWalletError'],
    [
      'a near-api-js timeout, even with a minified class name',
      withName(new TransactionTimeoutError(), 'a'),
      'TransactionTimeoutError',
    ],
    // Upstream names change between versions and a dApp handles them all alike, so none leak.
    ['another near-api-js error', withName(new Error('x'), 'NotEnoughBalanceError'), 'Error'],
    [
      'a Privy error with a name and code',
      Object.assign(withName(new Error('x'), 'PrivyApiError'), { code: 'too_many_requests' }),
      'Error',
    ],
    [
      'a Privy error with only a code',
      Object.assign(new Error('x'), { code: 'mfa_canceled' }),
      'Error',
    ],
    [
      'an error carrying its own type',
      Object.assign(new Error('x'), { type: 'ServerError' }),
      'Error',
    ],
    ['a thrown string', 'boom', 'Error'],
    ['a thrown null', null, 'Error'],
  ])('%s', (_, thrown, type) => {
    expect(toSignPageFailure(thrown).type).toBe(type);
  });
});

describe('toSignPageFailure() message', () => {
  it.each([
    ['an Error', new NotSignedInError(), 'User is not signed in to Privy'],
    ['a thrown string', 'boom', 'boom'],
    ['a thrown null', null, 'null'],
    ['an empty message', new Error(''), 'Error'],
  ])('uses a readable message for %s', (_, thrown, message) => {
    expect(toSignPageFailure(thrown).message).toBe(message);
  });
});

describe('toSignPageFailure() payload', () => {
  // The rules for each field are tested in sign-page-failure.test.ts.
  it('reads the transaction details attached to the thrown error', () => {
    const error = Object.assign(new Error('x'), {
      txHash: 'tx',
      blockHash: 'block',
      executedOutcomes: [],
    });
    expect(toSignPageFailure(error).payload).toEqual({
      txHash: 'tx',
      blockHash: 'block',
      executedOutcomes: [],
    });
  });

  it('omits payload when there are no transaction details', () => {
    expect(toSignPageFailure(new Error('x'))).not.toHaveProperty('payload');
  });
});
