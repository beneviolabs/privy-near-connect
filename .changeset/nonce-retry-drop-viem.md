---
'@peerfolio/privy-near-connect': patch
---

- A transaction that keeps hitting a nonce error now stops after 10 retries instead of retrying forever.
- `viem` is no longer a dependency.
