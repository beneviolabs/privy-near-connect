import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { TransactionTimeoutError } from 'near-api-js/rpc-errors';

import {
  isPrivySignedOutError,
  NoNearWalletError,
  NotSignedInError,
  toSigningError,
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
  // Privy throws it from its "must be logged in" check alone; this fails if an upgrade reuses it.
  it('user_signer_sign_error is thrown only when the user is not logged in', () => {
    const sdk = readFileSync(
      createRequire(import.meta.url).resolve('@privy-io/js-sdk-core'),
      'utf8',
    );
    const throwSites = sdk.match(/error:`[^`]*`,code:`user_signer_sign_error`/g) ?? [];

    expect(throwSites).toEqual([
      'error:`User must be logged in to sign a message with the user signer`,code:`user_signer_sign_error`',
    ]);
    expect(sdk.split('user_signer_sign_error').length - 1).toBe(1);
  });
});

describe('toSigningError() type', () => {
  it.each([
    [
      'prefers the error’s own string type',
      Object.assign(new Error('rpc failed'), { type: 'ServerError', code: 'ignored' }),
      'ServerError',
    ],
    [
      'uses the near-api-js export name when the class name was minified',
      withName(new TransactionTimeoutError(), 'a'),
      'TransactionTimeoutError',
    ],
    [
      'keeps a specific name such as PrivyApiError over its code',
      Object.assign(withName(new Error('x'), 'PrivyApiError'), { code: 'too_many_requests' }),
      'PrivyApiError',
    ],
    ['keeps one of our own error names', new NoNearWalletError(), 'NoNearWalletError'],
    [
      'falls back to a string code when the name is the generic Error',
      Object.assign(new Error('x'), { code: 'mfa_canceled' }),
      'mfa_canceled',
    ],
    ['falls back to Error when nothing better exists', new Error('x'), 'Error'],
    [
      'ignores a non-string type or code',
      Object.assign(new Error('x'), { type: 3, code: 401 }),
      'Error',
    ],
    ['handles a thrown string', 'boom', 'Error'],
    ['handles a thrown null', null, 'Error'],
  ])('%s', (_, thrown, type) => {
    expect(toSigningError(thrown).type).toBe(type);
  });
});

describe('toSigningError() message', () => {
  it('uses the error message', () => {
    expect(toSigningError(new NotSignedInError()).message).toBe('User is not signed in to Privy');
  });

  it.each([
    ['a thrown string', 'boom', 'boom'],
    ['a thrown null', null, 'null'],
    ['an empty message', new Error(''), 'Error'],
  ])('stays readable for %s', (_, thrown, message) => {
    expect(toSigningError(thrown).message).toBe(message);
  });
});

describe('toSigningError() payload', () => {
  it('omits payload when there are no transaction details', () => {
    expect(toSigningError(new Error('x'))).not.toHaveProperty('payload');
  });

  it('forwards the transaction and block hash', () => {
    const error = Object.assign(new Error('x'), { txHash: 'tx', blockHash: 'block' });
    expect(toSigningError(error).payload).toEqual({ txHash: 'tx', blockHash: 'block' });
  });

  it('omits blockHash when the transaction never executed (a timed-out send)', () => {
    const payload = toSigningError(Object.assign(new Error('x'), { txHash: 'tx' })).payload;
    expect(payload).toEqual({ txHash: 'tx' });
    expect(payload).not.toHaveProperty('blockHash');
  });

  it('forwards executed batch outcomes, including an empty list', () => {
    expect(toSigningError(Object.assign(new Error('x'), { executedOutcomes: [] })).payload).toEqual(
      {
        executedOutcomes: [],
      },
    );
    expect(
      toSigningError(Object.assign(new Error('x'), { txHash: 'tx', executedOutcomes: [{ id: 1 }] }))
        .payload,
    ).toEqual({ txHash: 'tx', executedOutcomes: [{ id: 1 }] });
  });

  it.each([
    ['a non-string txHash', { txHash: 42 }],
    ['a blockHash without a txHash', { blockHash: 'block' }],
    ['an empty txHash', { txHash: '' }],
    ['a non-array executedOutcomes', { executedOutcomes: 'nope' }],
  ])('ignores %s', (_, fields) => {
    expect(toSigningError(Object.assign(new Error('x'), fields))).not.toHaveProperty('payload');
  });
});
