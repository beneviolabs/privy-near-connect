import { describe, expect, it } from 'vitest';

import { parseSigningError } from '@/signing-error';

describe('parseSigningError()', () => {
  it('keeps a sign-page type, the message and valid transaction details', () => {
    expect(
      parseSigningError({
        type: 'TransactionTimeoutError',
        message: 'timed out',
        payload: { txHash: 'tx', blockHash: 'block', executedOutcomes: [], extra: 1 },
      }),
    ).toEqual({
      type: 'TransactionTimeoutError',
      message: 'timed out',
      payload: { txHash: 'tx', blockHash: 'block', executedOutcomes: [] },
    });
  });

  it.each([
    ['an unknown type', 'T'],
    ['a type only the executor creates', 'PopupBlockedError'],
    ['a missing type', undefined],
  ])('reports Error for %s and keeps the payload', (_, type) => {
    expect(parseSigningError({ type, message: 'x', payload: { txHash: 'tx' } })).toEqual({
      type: 'Error',
      message: 'x',
      payload: { txHash: 'tx' },
    });
  });

  it.each([
    ['a non-string message', { message: 42 }],
    ['an empty message', { message: '' }],
    ['a non-object error', undefined],
  ])('uses a generic message for %s', (_, raw) => {
    expect(parseSigningError(raw).message).toBe('Signing failed');
  });

  it.each([
    ['a non-object payload', 'tx'],
    ['a non-string txHash', { txHash: 42 }],
    ['an empty txHash', { txHash: '' }],
    ['a blockHash without a txHash', { blockHash: 'block' }],
    ['a non-array executedOutcomes', { executedOutcomes: 'nope' }],
  ])('drops %s', (_, payload) => {
    expect(parseSigningError({ type: 'Error', message: 'x', payload })).not.toHaveProperty(
      'payload',
    );
  });
});
