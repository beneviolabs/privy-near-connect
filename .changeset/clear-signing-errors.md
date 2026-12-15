---
'@peerfolio/privy-near-connect': minor
---

Signing errors now tell dApps what went wrong and include the transaction details.

**Breaking changes**

- Wallet calls reject with a plain object, `{ name, type, message, payload? }`, not an `Error`. `instanceof Error` is `false` and there is no `stack`. Check `error.type`, or use `isSigningFailure(error)`.
- `signAndSendTransactions` sends transactions one at a time, in order, and stops at the first failure.
- `@privy-io/js-sdk-core` (`>=0.60.0 <1.0.0`) is now a peer dependency. Install it in your sign page app.
- `PrivyNearWallet` only has `type`, `chain_type`, `id` and `address`.
- `SignPageSession` has a new required `reject(error)` method, which matters only if you build sessions yourself, such as in test mocks.

**New**

- `@peerfolio/privy-near-connect/errors` exports `isSigningFailure` and the error types. Each `type` and `payload` field is documented there.
- `payload` has `txHash` and `blockHash` for the failed transaction, and, for batches, `executedOutcomes`, the transactions that already went through. Skip those when you retry.
- A signed-out visitor now gives `NotSignedInError` instead of "No tokens found in storage".
- `SignPagePlugin` shows Approve only when signing can work. Otherwise it shows the reason and a Close button, which sends that reason to the dApp.
- `@peerfolio/privy-near-connect/sign-page` exports its error classes, `isPrivySignedOutError` and the option types.
- `rpcOptions.headers` is now sent with RPC requests.
- The package no longer depends on `viem` or `@near-js/crypto`.
- `SignPagePlugin` keeps its styles in webpack and Next.js apps, which used to drop the `theme.css` import.
- A transaction that keeps hitting a nonce error now stops after 10 retries instead of retrying forever.

**Upgrading**

1. Update your dApp's error handling.
2. Bump the executor commit in each dApp's `manifest.json`.
   **TODO(release): link the executor file at the release commit.**
3. Upgrade this package on your sign page and install `@privy-io/js-sdk-core`.

Any order works. When a future release adds error types, upgrade the executor first.
