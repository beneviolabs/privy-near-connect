import { describe, expect, it } from 'vitest';

import { isSigningFailure, parseSigningFailure } from '@/errors';

describe('isSigningFailure()', () => {
  it('accepts a failure the executor rejects with', () => {
    expect(isSigningFailure({ name: 'Error', type: 'Error', message: 'failed' })).toBe(true);
  });

  it.each([
    ['an Error', new Error('failed')],
    ['an unknown type', { type: 'PrivyApiError', message: 'failed' }],
    ['a missing message', { type: 'Error' }],
    ['null', null],
    ['a string', 'failed'],
  ])('rejects %s', (_, value) => {
    expect(isSigningFailure(value)).toBe(false);
  });
});

describe('parseSigningFailure()', () => {
  it('keeps a known type, the message and well-formed transaction details', () => {
    expect(
      parseSigningFailure({
        type: 'TransactionTimeoutError',
        message: 'timed out',
        payload: { txHash: 'tx', blockHash: 'block', executedOutcomes: [], extra: 1 },
      }),
    ).toEqual({
      name: 'TransactionTimeoutError',
      type: 'TransactionTimeoutError',
      message: 'timed out',
      payload: { txHash: 'tx', blockHash: 'block', executedOutcomes: [] },
    });
  });

  it('turns an unknown type into Error', () => {
    expect(parseSigningFailure({ type: 'PrivyApiError', message: 'x' }).type).toBe('Error');
  });

  it('gives a readable message when the sign page sent none', () => {
    expect(parseSigningFailure({ type: 'Error' }).message).toBe('Signing failed');
  });

  it.each([
    ['a non-object payload', 'tx'],
    ['a non-string txHash', { txHash: 42 }],
    ['an empty txHash', { txHash: '' }],
    ['a blockHash without a txHash', { blockHash: 'block' }],
    ['a non-array executedOutcomes', { executedOutcomes: 'nope' }],
  ])('drops %s', (_, payload) => {
    expect(parseSigningFailure({ type: 'Error', message: 'x', payload })).not.toHaveProperty(
      'payload',
    );
  });
});
