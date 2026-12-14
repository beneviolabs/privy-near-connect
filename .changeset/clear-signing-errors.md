---
'@peerfolio/privy-near-connect': minor
---

Give dApps stable error types and the transaction details they need after a failure.

**Breaking changes**

- Wallet calls reject with a plain object, `{ name, type, message, payload? }`, instead of an `Error`. near-connect's sandbox strips custom fields from `Error`s, so `type` and `payload` never reached dApps before. As a result:
  - `instanceof Error` is `false`. Use `isSigningFailure(error)` or check `error.type`.
  - `String(error)` gives `"[object Object]"`. Use `error.message`.
  - There is no `stack`, and error trackers such as Sentry record it as a non-Error object. Report `error.type` and `error.message`.
- `signAndSendTransactions` sends transactions one at a time, in order, and stops at the first failure. Before, near-api-js sent them all at once, so later transactions still ran after an earlier one failed. On retry, drop the transactions listed in `error.payload.executedOutcomes`.
- `SignPageSession` has a new required `reject(error)` method. Code that builds sessions itself, such as test mocks, must add it.

**New**

- `@peerfolio/privy-near-connect/errors` exports `isSigningFailure` and the `SigningFailure`, `SigningFailureType` and `SigningFailurePayload` types. It has no side effects.
- `type` is one of `NotSignedInError`, `NoNearWalletError`, `TransactionTimeoutError`, `PopupBlockedError`, `WindowClosedError`, `ReadyTimeoutError` or `Error`. Everything else, including Privy and near-api-js errors, is `Error`, with the details in `message`. New types may be added in minor releases, so keep a `default` branch.
- `payload` carries `txHash` (once signed, timeouts included), `blockHash` (only if it executed) and, once a batch has started sending, `executedOutcomes`. If it is missing, nothing in the batch went through.
- A signed-out or expired Privy session reports `NotSignedInError` instead of "No tokens found in storage", and keeps `executedOutcomes` if it happens mid-batch. `SignPagePlugin` shows a not-signed-in message with a Close button that reports it to the dApp.
- `@peerfolio/privy-near-connect/sign-page` exports `isPrivySignedOutError(error)`, for custom sign pages that check the Privy session themselves. Privy's `user.get()` throws for a signed-out visitor instead of returning no user.
- The executor re-checks every error the sign page sends, so an older sign page can't pass it an unknown `type` or malformed details.

**Upgrading**

1. Update your dApp's error handling to use `error.type` and `error.message`, or `isSigningFailure`.
2. Bump the executor commit in each dApp's `manifest.json`. This is the step that changes what your dApp receives.
   **TODO(release): link the executor file at the release commit.**
3. Upgrade this package on your sign page.

The executor and sign page work with each other's previous version, so a different order won't break anything; it only delays the new types. When a future release adds a `type`, upgrade the executor before the sign page: an older executor reports a type it doesn't know as `Error`.
