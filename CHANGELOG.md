# @peerfolio/privy-near-connect

## 0.1.0

### Minor Changes

- 2a97e07: Signing errors now tell dApps what went wrong and include the transaction details.

  **Breaking changes**

  - Wallet calls reject with a plain object, `{ name, type, message, payload? }`, not an `Error`. Before, near-connect's sandbox stripped `type` and transaction details from `Error`s, so dApps never saw them. `instanceof Error` is `false` and there is no `stack`. Check `error.type`, or use `isSigningFailure(error)`.
  - `signAndSendTransactions` sends transactions one at a time, in order, and stops at the first failure. Before, they were all sent at once, so a transaction could run before one it depends on, or after one failed.
  - `@privy-io/js-sdk-core` (`>=0.60.0 <1.0.0`) is now a peer dependency. Before, the package brought its own copy, which could differ from yours. Install it in your sign page app.
  - `PrivyNearWallet` only has `type`, `chain_type`, `id` and `address`, instead of Privy's full account type.
  - The sign page's `TimeoutError` (the dApp's request didn't arrive in time) is now `SignRequestTimeoutError`.
  - `SignPageSession` has a new required `reject(error)` method, which matters only if you build sessions yourself, such as in test mocks.

  **New**

  - `@peerfolio/privy-near-connect/errors` exports `isSigningFailure` and the error types. Each `type` and `payload` field is documented there.
  - `payload` has `txHash` and `blockHash` for the failed transaction, and, for batches, `executedOutcomes`, the transactions that already went through. Skip those when you retry.
  - A signed-out visitor now gives `NotSignedInError` instead of "No tokens found in storage".
  - `SignPagePlugin` now checks the visitor's Privy account before showing Approve, even when `options.wallet` is passed. If the check fails for any reason, including a network error or rate limit, it shows the reason and a Close button instead of Approve. Close sends that reason to the dApp. Before, a failed check was ignored and the dApp only learned that the window closed.
  - `@peerfolio/privy-near-connect/sign-page` exports its error classes, `isPrivySignedOutError` and the option types.
  - `rpcOptions.headers` is now sent with RPC requests. Before, it was documented but ignored.
  - The package no longer depends on `viem` or `@near-js/crypto`.
  - `SignPagePlugin` keeps its styles in webpack and Next.js apps. Before, they dropped the `theme.css` import.
  - A transaction that keeps hitting a nonce error now stops after 10 retries. Before, it retried forever.

  **Upgrading**

  1. Update your dApp's error handling.
  2. Bump the executor commit in each dApp's `manifest.json`.
     **TODO(release): link the executor file at the release commit.**
  3. Upgrade this package on your sign page and install `@privy-io/js-sdk-core`.

  Any order works. When a future release adds error types, upgrade the executor first.

## 0.0.8

### Patch Changes

- 256469a: Add runtime opt-in debug logging for sign-page and executor diagnostics while keeping production logging disabled by default.

## 0.0.7

### Patch Changes

- 2c340d5: Misc updates and fixes (+dependabot)

## 0.0.6

### Patch Changes

- 1512919: Sign-page approval disclosure, listener cleanup, and build fixes

## 0.0.5

### Patch Changes

- bfd3240: Handle popup blocking in executor and improve handshake init timeout.

## 0.0.4

### Patch Changes

- 564d1ec: Build the package automatically during pack/publish so published tarballs always include the `dist/` files referenced by the package exports.

## 0.0.3

### Patch Changes

- 59801fe: Bump @hotlabs/near-connect

## 0.0.2

### Patch Changes

- Make allowedOrigins a mandatory argument.
- Use better error payload structure in channelMsg
- Post signing error to caller window
