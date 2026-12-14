---
'@peerfolio/privy-near-connect': patch
---

Smaller install: the package no longer depends on `viem` or `@near-js/crypto`. It uses what `near-api-js` and `@scure/base` already provide.

Fix the sign page showing up without styles in webpack and Next.js apps. The package said it had no side effects, so these bundlers dropped `import '@peerfolio/privy-near-connect/sign-page-plugin/theme.css'`. CSS files are now marked as having side effects, so the import is kept.
