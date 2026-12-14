/**
 * Internal: what the sign page sends the executor when signing fails. No public entry exports it,
 * so apps never see this shape.
 *
 *   sign page ──SignPageFailure──▶ executor ──SigningFailure──▶ dApp
 *              (internal)                    (public)
 *
 * The executor checks it again with `parseSignPageFailure` and turns it into the public
 * `SigningFailure` (`src/errors.ts`). Bundled into the executor, so keep its imports light.
 */
import type { SigningFailure, SigningFailurePayload, SigningFailureType } from '@/errors';

// The public types a sign page may send, each the `name` of the error it stands for. The executor's
// own types (popup blocked, window closed, ready timeout) are never valid on the wire.
const SIGN_PAGE_FAILURE_TYPES = [
  'NotSignedInError',
  'NoNearWalletError',
  'TransactionTimeoutError',
  'Error',
] as const satisfies readonly SigningFailureType[];

export type SignPageFailureType = (typeof SIGN_PAGE_FAILURE_TYPES)[number];

/**
 * What the sign page sends the executor when signing fails. The executor turns it into the
 * `SigningFailure` the dApp receives.
 */
export type SignPageFailure = Omit<SigningFailure, 'name' | 'type'> & { type: SignPageFailureType };

/**
 * Turns any value into a valid `SignPageFailure`. The sign page builds its failure through this
 * before sending, and the executor runs it again on what arrives, because the sign page may run another
 * version of this library. Each field is checked on its own, so an unknown `type` keeps its payload.
 */
export function parseSignPageFailure(raw: unknown): SignPageFailure {
  const { type, message, payload } = fields(raw);
  const details = fields(payload);
  const txHash = nonEmptyString(details.txHash);
  // Only executed transactions have a block hash; without a txHash it would be a lookup's block.
  const blockHash = txHash && nonEmptyString(details.blockHash);
  const { executedOutcomes } = details;

  const parsed: SigningFailurePayload = {
    ...(txHash && { txHash }),
    ...(blockHash && { blockHash }),
    // Items are near-api-js outcomes from the sign page; only the array itself is checked.
    ...(Array.isArray(executedOutcomes) && { executedOutcomes }),
  };
  return {
    type: (SIGN_PAGE_FAILURE_TYPES as readonly unknown[]).includes(type)
      ? (type as SignPageFailureType)
      : 'Error',
    message: nonEmptyString(message) ?? 'Signing failed',
    ...(Object.keys(parsed).length && { payload: parsed }),
  };
}

function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}
