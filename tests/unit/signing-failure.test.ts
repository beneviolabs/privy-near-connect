import { describe, expect, it } from 'vitest';

import { isSigningFailure } from '@/errors';

describe('isSigningFailure()', () => {
  it.each([
    ['a known type', { name: 'Error', type: 'Error', message: 'failed' }],
    ['a type added in a newer executor', { name: 'NewError', type: 'NewError', message: 'failed' }],
  ])('accepts a failure with %s', (_, value) => {
    expect(isSigningFailure(value)).toBe(true);
  });

  it.each([
    ['an Error, such as near-connect’s own', Object.assign(new Error('failed'), { type: 'Error' })],
    ['a missing message', { type: 'Error' }],
    ['a missing type', { message: 'failed' }],
    ['null', null],
    ['a string', 'failed'],
  ])('rejects %s', (_, value) => {
    expect(isSigningFailure(value)).toBe(false);
  });
});
