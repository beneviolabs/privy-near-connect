---
'@peerfolio/privy-near-connect': minor
---

Give dApps stable error types and the transaction details they need after a failure.

**Breaking changes**

- Wallet calls reject with a plain object, `{ name, type, message, payload? }`, instead of an `Error`. near-connect's sandbox strips custom fields from `Error`s, so `type` and `payload` never reached dApps before. As a result:
  - `instanceof Error` is `false`. Use `isSigningFailure(error)` or check `error.type`.
  - `String(error)` gives `"[object Object]"`. Use `error.message`.
  - There is no `stack`, and error trackers such as Sentry record it as a non-Error object. Report it with `error.message` and `error.type`.
- `signAndSendTransactions` sends transactions one at a time, in order, and stops at the first failure. Before, near-api-js sent them all at once, so later transactions still ran after an earlier one failed. On retry, drop the transactions listed in `error.payload.executedOutcomes`.
- `SignPageSession` has a new required `reject(error)` method. Code that builds sessions itself, such as test mocks, must add it.

**New**

- `@peerfolio/privy-near-connect/errors` exports `isSigningFailure`, `SigningFailure`, `SigningFailureType` and `SIGNING_FAILURE_TYPES`, with no side effects.
- `type` is one of a fixed set: `NotSignedInError`, `NoNearWalletError`, `TransactionTimeoutError`, `PopupBlockedError`, `WindowClosedError`, `ReadyTimeoutError` or `Error`. Everything else, including Privy and near-api-js errors, is `Error`, with the details in `message`.
- A signed-out or expired Privy session reports `NotSignedInError` instead of "No tokens found in storage". `SignPagePlugin` shows a not-signed-in message with a Close button that reports it to the dApp.
- Failed transactions include `payload.txHash`, timeouts included, and `payload.blockHash` only when the transaction executed.

**Upgrading**

The sign page and the executor can be upgraded in either order: each works with the other's previous version.

1. Upgrade the package on your sign page. Old executors still reject with an `Error` carrying the message.
2. Update dApp error handling to use `error.type` and `error.message` (or `isSigningFailure`).
3. Bump the executor commit SHA in each dApp's `manifest.json`. The new error shape reaches a dApp only at this step.
