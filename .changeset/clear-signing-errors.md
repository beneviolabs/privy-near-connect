---
'@peerfolio/privy-near-connect': patch
---

Give dApps stable error types and the transaction facts they need after a failure.

- A signed-out or expired Privy session now reports `NotSignedInError` instead of "No tokens found in storage", and `SignPagePlugin` shows a not-signed-in message instead of a blank account.
- Popup blocked, popup closed and sign-page load timeouts now carry `type` (`PopupBlockedError`, `WindowClosedError`, `ReadyTimeoutError`).
- Privy errors without a name report their error code instead of `Error`; near-api-js errors report their class name even when the sign page is minified.
- Failed transactions include `txHash` in `error.payload`, including timeouts, where the transaction may still land.
- `signAndSendTransactions` now sends transactions one at a time, in order (near-api-js sent them in parallel), and a failure includes `completed`, the outcomes of the ones that went through.
