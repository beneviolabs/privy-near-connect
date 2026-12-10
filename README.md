# Privy NEAR Connect

This SDK enables developer's to set up their own NEAR wallet on top of [Privy's embedded wallet infrastructure](https://docs.privy.io/security/wallet-infrastructure/architecture), and connect it to the NEAR ecosystem through the [near-connect lib](https://github.com/azbang/near-connect). It includes a customizable sign page plugin that can be hosted by the developer and used to perform signing operations from any dApp.

While most of the examples from this library use React, the library is framework-agnostic.
An [example React app](./examples/react/) is also included to demonstrate usage of the sign page plugin. It is hosted [here](https://beneviolabs.github.io/privy-near-connect/) but note that you need to plug in your own Privy credentials to work it.

`@peerfolio/privy-near-connect` is the official npm package for this repository. The code is maintained in the `beneviolabs/privy-near-connect` GitHub repository, while the published package uses the `@peerfolio` npm scope.

## Contributing

For development setup, release process, and troubleshooting see [CONTRIBUTING.md](./CONTRIBUTING.md).

## Getting Started

1. Install `@peerfolio/privy-near-connect` NPM package into your project
  ```bash
  npm install @peerfolio/privy-near-connect
  ```

2. Setup Privy per [their docs](https://docs.privy.io/recipes/core-js#prerequisites) to obtain your Privy App ID, and optionally a Client ID.

   2.1 Create an app in the [Privy Dashboard](https://dashboard.privy.io) and copy its App ID from the app settings.

   2.2 (Optional) Create an [app client](https://docs.privy.io/basics/get-started/dashboard/app-clients) and copy its Client ID. You can skip this for a single web app: without a Client ID, your app's default settings apply. If you run several environments (e.g. prod, staging, previews), create a client for each so they can have their own settings, such as allowed origins or session length.

   Either way, set your app's allowed origins in the dashboard so your App ID can't be used from other sites.

3. Setup near-connect on your app

  i. Add a manifest.json to your dApp with the URL of your sign page:

  <!-- TODO(release): point `executor` at the commit that ships the new error shape. -->

  ```json
  {
  "version": "1.0.0",
  "wallets": [
    {
      "id": "myprivywallet",
      "name": "My Privy Wallet",
      "icon": "https://yourdapp.com/favicon.ico",
      "description": "Web wallet for NEAR.",
      "website": "https://yourdapp.com",
      "version": "1.0.0",
      "executor": "https://raw.githubusercontent.com/beneviolabs/privy-near-connect/3d56b782669d242a1ea432921e291abc26b4ebc7/executor.js",
      "type": "sandbox",
      "platform": {
        "web": "https://yourdapp.com"
      },
      "features": {
        "signMessage": true,
        "signInWithoutAddKey": true,
        "signInAndSignMessage": true,
        "signInWithFunctionCallKey": true,
        "signAndSendTransaction": true,
        "signAndSendTransactions": true,
        "mainnet": true,
        "testnet": true
      },
      "permissions": {
         // important
        "isPrivyConnect": true,
        "storage": true,
        "allowsOpen": [
          "https://yourdapp.com"
        ]
      },
      "metadata": {
        "signPageURL": "https://yourdapp.com/sign",
        "debug": false
      }
    },
    ]
  }
  ```

  > **Pin the `executor` URL to an immutable commit.** near-connect fetches and runs the
  > `executor` script at runtime with no integrity check, so the URL determines what code
  > executes in your users' browsers. Reference a specific commit SHA
  > (`.../<commit-sha>/executor.js`) rather than a mutable branch like
  > `.../refs/heads/release/executor.js` — a branch URL silently picks up whatever is pushed
  > to that branch next. Bump the SHA deliberately when you adopt a new executor build, and
  > treat write access to the branch it is built from as security-sensitive.

  `metadata.debug` is an optional runtime switch for executor diagnostics. It defaults to
  `false`; set it to `true` temporarily when debugging popup handshakes or executor messages.
  Debug logging can include signing request and response objects, so do not enable it in
  production.

  ii. Initialize near-connect in your dApp and specify the wallet from the manifest:

  ```js
  import { NearConnector } from '@hot-labs/near-connect';

  const connector = new NearConnector({
    manifest: '/manifest.json',
    network: 'mainnet',
  });

  // Listen for account sign in
  connector.on("wallet:signIn", async () => {
    const w = await connector.wallet();
    const accounts = await w.getAccounts({ network });
    // optionally set wallet reference and accounts in your app context
  });

  // Initiates connector and triggers "wallet:signIn"
  // This will open the sign page in a popup and prompt the user to sign in with their wallet. Once they do, the popup will close and the promise will resolve with their account(s).
  // You may want to trigger this in your app's login flow
  await connector.connect({ walletId: 'myprivywallet' }); // walletId should match the id field in your manifest for the wallet you set up.
  ```


4. Setup a signing screen route in your app on `/sign` (or any path you prefer, just make sure to update the manifest.json with the correct URL).

  ```jsx
  // **Option A**: Build your own custom signing page UI
  import { initSigningPage } from '@peerfolio/privy-near-connect/sign-page';
  import Privy, { LocalStorage } from '@privy-io/js-sdk-core';
  import {useEffect, useState} from 'react';

  // Load these from your app's environment/config. For example, in Vite you might use
  // `import.meta.env.VITE_PRIVY_APP_ID` and `import.meta.env.VITE_PRIVY_APP_CLIENT_ID`.
  // In Next.js the equivalent would typically be
  // `process.env.NEXT_PUBLIC_PRIVY_APP_ID` and `process.env.NEXT_PUBLIC_PRIVY_APP_CLIENT_ID`.
  const PRIVY_APP_ID = import.meta.env.VITE_PRIVY_APP_ID
  const PRIVY_APP_CLIENT_ID = import.meta.env.VITE_PRIVY_APP_CLIENT_ID // optional, see step 2.2

  export default function SignPage() {
    const [ready, setReady] = useState(false);

    // Recommended: Optionally check here that user is authed to Privy
    const privyClient = new Privy({
      appId: PRIVY_APP_ID,
      clientId: PRIVY_APP_CLIENT_ID || undefined,
      storage: new LocalStorage(),
    });

    useEffect(() => {
      // important if you have a custom domain on privy with
      // httponly cookie access since Privy client will otherwise call auth.privy.io to auth
      // instead of your custom domain, resulting in 401 error.
      privyClient.initialize().then(() => setReady(true));
    }, []);

    let session;

    // You may also specify the wallet to be used for signing here if a user has multiple wallets in their Privy account. Check the jsdoc for this function for details.
    initSigningPage(privyClient, {
      allowedOrigins: ['https://yourdapp.example.com'],
      debug: false,
    }).then((s) => { session = s });

    return ready ? (
      <div>
        <h1>Wanna sign this?</h1>
        {/* Show the requesting origin so users can verify who is asking */}
        <p>Requested by: <strong>{session?.targetOrigin}</strong></p>
        <pre>
          {JSON.stringify(session?.payload, null, 2)}
        </pre>
        <button onClick={() => {session.sign()}}>
          Sign with your wallet
        </button>
        <button onClick={() => {window.close()}}>
          Reject
        </button>
      </div>
    ) : null;
  }

  // **Option B**: Use the SignPagePlugin component for a pre-built signing page UI
  import { SignPagePlugin } from '@peerfolio/privy-near-connect/sign-page-plugin';
  import '@radix-ui/themes/styles.css';
  import '@peerfolio/privy-near-connect/sign-page-plugin/theme.css';

  export default function SignPage() {
    ...
    return (
      <SignPagePlugin
        privy={privyClient}
        options={{ allowedOrigins: ['https://yourdapp.example.com'], debug: false }}
      />
    );
  }
  ```

  `SignPageOptions.debug` is an optional runtime switch for popup, signing, and account
  diagnostics. It defaults to `false`; set it to `true` only while troubleshooting. Detailed
  debug output may include signing payloads, linked-account data, and result or error objects,
  so leave it disabled in production.

This page will be opened in a popup by the near-connect SDK when a signing request is made from the dApp.

5. Ensure users can log in with whichever preferred auth method(s) you want to support. Here is an example using SMS login:

  ```jsx
  import { useState } from "react";
  import { useLoginWithSms } from "@privy-io/react-auth";

  export default function LoginWithSms() {
    const [phoneNumber, setPhoneNumber] = useState("");
    const [code, setCode] = useState("");
    const { state, sendCode, loginWithCode } = useLoginWithSms();

    return (
      <div>
        {/* Prompt your user to enter their phone number */}
        <input onChange={(e) => setPhoneNumber(e.currentTarget.value)} value={phoneNumber} />
        {/* Once a phone number has been entered, send the OTP to it on click */}
        <button onClick={() => sendCode({ phoneNumber })}>Send Code</button>

        {/* Prompt your user to enter the OTP */}
        <input onChange={(e) => setCode(e.currentTarget.value)} value={code} />
        {/* Once an OTP has been entered, submit it to Privy on click */}
        <button onClick={() => loginWithCode({ code })}>Log in</button>
      </div>
    );
  }
  ```

  Once a user auths with Privy, the requisite cookies/local storage will be set on their
browser. This allows the sign page to auth during calls to Privy APIs for signing operations.


6. Use the wallet to sign transactions/messages from your dApp as you normally would:

  ```jsx
  const w = await connector.wallet();
  // This will open the signing page you set up in your app to prompt the user to approve the transaction. Once they approve or reject, the popup will close and the promise will resolve with the signed transaction or reject with an error.
  const result = await w.signAndSendTransaction({...txn});
  ```


## Handling errors

When signing fails, the promise rejects with a plain object, `{ name, type, message, payload? }`, not an `Error` instance. near-connect passes the rejection out of its sandbox with `postMessage`, which strips every custom field from an `Error`, so a plain object is the only shape whose fields reach your app. Branch on `type`; `name` repeats it.

To type the rejection, import from `@peerfolio/privy-near-connect/errors`. That entry has no side effects, unlike `./executor`, which registers the wallet when loaded. `isSigningFailure` also tells this wallet's failures apart from near-connect's own `Error`s.

```ts
import { isSigningFailure } from '@peerfolio/privy-near-connect/errors';

try {
  await wallet.signAndSendTransactions({ transactions });
} catch (error) {
  if (!isSigningFailure(error)) throw error;
  switch (error.type) {
    case 'NotSignedInError':
      return showLogin();
    case 'WindowClosedError':
      return; // the user cancelled
    case 'TransactionTimeoutError':
      return checkLater(error.payload?.txHash); // may still land: don't resend blindly
    default: // keep this: new types may be added in minor releases
      showError(error.message);
  }
}
```

| `type` | Meaning | Suggested handling |
|---|---|---|
| `NotSignedInError` | The visitor has no Privy session on the sign page, or it expired. `SignPagePlugin` shows a Close button that reports this. | Send the user through your Privy login, then retry. |
| `NoNearWalletError` | The user is signed in but has no NEAR wallet linked. | Create or link a NEAR wallet. |
| `PopupBlockedError` | The browser blocked the sign popup. | Ask the user to allow popups, then retry from a click. |
| `WindowClosedError` | The user closed or cancelled the sign popup. | Treat as a rejection. |
| `ReadyTimeoutError` | The sign page never loaded (network error, crash). | Check the sign page URL and console. |
| `TransactionTimeoutError` | The RPC stopped waiting. **The transaction may still succeed.** | Don't blindly retry: look up `error.payload.txHash` first. |
| `Error` | Anything else: a failed transaction, a Privy error, a cancelled MFA prompt. | Show `error.message`. |

`type` is always one of these values; new ones may be added in minor releases. Names from Privy or near-api-js are not forwarded, because they change between versions. `message` describes the failure, and the sign page's console has the original error when `debug` is on.

`error.payload` holds transaction details, whatever the `type`. Every field is optional:

| Field | When it's present |
|---|---|
| `txHash` | The failed transaction was signed. Present after a timeout, when it may still land. |
| `blockHash` | The failed transaction executed. Missing after a timeout. |
| `executedOutcomes` | A `signAndSendTransactions` failure once sending started, including `NotSignedInError`: the outcomes of the transactions that went through first, as a successful call returns them, or `[]` if the first one failed. Missing if the batch failed before sending anything (for example, the visitor was signed out from the start), and for single transactions and message signing. |

`signAndSendTransactions` sends transactions one at a time, in array order, waiting for each to execute before sending the next. This matches how most NEAR wallets behave, though no NEP requires it. **A failure stops the rest of the batch.** On retry, drop the transactions listed in `error.payload.executedOutcomes`.

Note: on the sign page itself, `privy.user.get()` *rejects* (it does not return `{ user: null }`) when nobody is signed in, with `error.code === 'missing_or_invalid_token'`. Treat that code as "show your login form"; let any other error surface.

## Architecture

### Message flow

```mermaid
sequenceDiagram
  autonumber
  participant E as dApp<br>[near-connect (executor.js)]
  participant P as dApp<br>[sign page popup]
  participant PR as Privy (embedded wallet)

  E->>P: window.selector.open(signPageURL)
  P->>PR: mount hidden iframe
  P->>E: postMessage({ type: 'READY' })
  E->>P: popup.postMessage({ type: 'SIGN_REQUEST', payload })
  P->>PR: sign payload
  PR-->>P: signed result
  P->>E: postMessage(result OR error)
  Note over P: window.close()
  Note over E: resolves promise
```


### Cross-origin support

The signing page may be hosted on a different origin from the dApp. `allowedOrigins` is required
for `initSigningPage`, so developers must explicitly choose either a restrictive allowlist or every domain:

```ts
initSigningPage(privy, { allowedOrigins: ['https://dapp.example.com'] });
```

Or to allow any origin (e.g. for general-purpose wallets), opt in explicitly:

```ts
initSigningPage(privy, { allowedOrigins: 'dangerouslyAllowAllOrigins' });
```

`'dangerouslyAllowAllOrigins'` is appropriate for general-purpose wallets that accept requests
from any dApp. Most single-dApp deployments should use an explicit origin list to prevent a
malicious window from sending an unexpected payload.
