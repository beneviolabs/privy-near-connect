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
- `@privy-io/js-sdk-core` is now a peer dependency (`>=0.60.0 <1.0.0`), so your app's Privy client is the one this package uses. Install it in your app if you haven't already. Before, the package brought its own copy, which could be a different version from yours, giving TypeScript errors when passing your client in and a second copy of Privy in your bundle.
- `PrivyNearWallet` lists only the fields this package reads (`type`, `chain_type`, `id`, `address`) instead of extending Privy's account type, so it no longer depends on `@privy-io/api-types`. Code that reads other Privy fields off it must use Privy's own type.
- `SignPageSession` has a new required `reject(error)` method. Code that builds sessions itself, such as test mocks, must add it.

**New**

- `@peerfolio/privy-near-connect/errors` exports `isSigningFailure` and the `SigningFailure`, `SigningFailureType` and `SigningFailurePayload` types. It has no side effects.
- `type` is one of `NotSignedInError`, `NoNearWalletError`, `TransactionTimeoutError`, `PopupBlockedError`, `WindowClosedError`, `ReadyTimeoutError` or `Error`. Everything else, including Privy and near-api-js errors, is `Error`, with the details in `message`. New types may be added in minor releases, so keep a `default` branch.
- `payload` carries `txHash` (once signed, timeouts included), `blockHash` (only if it executed) and, once a batch has started sending, `executedOutcomes`. If it is missing, nothing in the batch went through.
- A signed-out or expired Privy session reports `NotSignedInError` instead of "No tokens found in storage", and keeps `executedOutcomes` if it happens mid-batch. `SignPagePlugin` shows a not-signed-in message with a Close button that reports it to the dApp. It also shows a Close button, instead of an Approve that can only fail, when the user has no linked NEAR wallet (`NoNearWalletError`) or the Privy check fails for another reason, such as a network error; the dApp gets that reason. It now waits for this check before showing the request, with "Loading…" meanwhile.
- `@peerfolio/privy-near-connect/sign-page` exports `isPrivySignedOutError(error)`, for custom sign pages that check the Privy session themselves. Privy's `user.get()` throws for a signed-out visitor instead of returning no user.
- `@peerfolio/privy-near-connect/sign-page` exports the errors `initSigningPage` and `session.sign()` throw, so you can check for them with `instanceof`: `NoOpenerError`, `MissingAllowedOriginsError`, `WildcardOriginError`, `SignRequestTimeoutError` (the dApp's request didn't arrive in time), `NotSignedInError`, `NoNearWalletError`, `UnsupportedSigningPayloadError` and `WindowOpenerClosedError`. It also exports the `PrivyNearWallet`, `RpcOptions` and `SigningPayload` types used by `SignPageOptions`.
- `rpcOptions.headers` is now sent with RPC requests. It was documented but ignored, so headers such as an RPC API key never reached the RPC.
- The executor re-checks every error the sign page sends, so an older sign page can't pass it an unknown `type` or malformed details.

**Upgrading**

1. Update your dApp's error handling to use `error.type` and `error.message`, or `isSigningFailure`.
2. Bump the executor commit in each dApp's `manifest.json`. This is the step that changes what your dApp receives.
   **TODO(release): link the executor file at the release commit.**
3. Upgrade this package on your sign page, and install `@privy-io/js-sdk-core` there if it isn't already a dependency.

The executor and sign page work with each other's previous version, so a different order won't break anything; it only delays the new types. When a future release adds a `type`, upgrade the executor before the sign page: an older executor reports a type it doesn't know as `Error`.
