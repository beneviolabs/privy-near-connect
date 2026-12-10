---
'@peerfolio/privy-near-connect': minor
---

Give dApps stable error types and the transaction details they need after a failure.

**Changed behaviour**

- Wallet calls now reject with a plain object, `{ name, type, message, payload? }`, instead of an `Error`. near-connect's sandbox strips custom fields from `Error`s, so `type` and `payload` never reached dApps before. `error.message` still works; `instanceof Error` no longer matches.
- `signAndSendTransactions` now sends transactions one at a time, in order, and stops at the first failure. Before, near-api-js sent them all in parallel, so later transactions still ran after an earlier one failed. On retry, drop the transactions listed in `error.payload.executedOutcomes`.
- `SignPageSession` has a new required `reject(error)` method. Code that builds sessions itself (for example test mocks) needs to add it.

**New**

- A signed-out or expired Privy session reports `NotSignedInError` instead of "No tokens found in storage". `SignPagePlugin` shows a not-signed-in message with a Close button that reports it to the dApp.
- Popup blocked, popup closed and sign-page load timeouts have types: `PopupBlockedError`, `WindowClosedError`, `ReadyTimeoutError`.
- `type` is now one of a fixed set (see the README). Every other failure, including Privy and near-api-js errors, has `type: 'Error'`, with the details in `message`.
- Failed transactions include `payload.txHash`, timeouts included; `payload.blockHash` only when the transaction executed.
