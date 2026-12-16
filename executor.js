// src/types.ts
var CHANNEL_SOURCE = "privy-near-connect";
var channelMsg = {
  /**
   * Builds a `READY` message.
   * @returns A `READY` message.
   */
  ready: () => ({ source: CHANNEL_SOURCE, type: "READY" }),
  /**
   * Builds a `SIGN_REQUEST` message.
   * @param payload - Signing payload.
   * @returns A `SIGN_REQUEST` message.
   */
  signRequest: (payload) => ({
    source: CHANNEL_SOURCE,
    type: "SIGN_REQUEST",
    payload
  }),
  /**
   * Builds a `RESULT` message.
   * @param result - Signing result.
   * @returns A `RESULT` message.
   */
  result: (result) => ({
    source: CHANNEL_SOURCE,
    type: "RESULT",
    result
  }),
  /**
   * Builds an `ERROR` message.
   * @param error - What the sign page reports.
   * @returns An `ERROR` message.
   */
  error: (error) => ({
    source: CHANNEL_SOURCE,
    type: "ERROR",
    error
  })
};

// src/log.ts
function createLogger(prefix, enabled = false) {
  return {
    debug: (...args) => {
      if (enabled) console.debug(prefix, ...args);
    }
  };
}

// src/sign-page-failure.ts
var SIGN_PAGE_FAILURE_TYPES = [
  "NotSignedInError",
  "NoNearWalletError",
  "TransactionTimeoutError",
  "Error"
];
function parseSignPageFailure(raw) {
  const { type, message, payload } = fields(raw);
  const details = fields(payload);
  const txHash = nonEmptyString(details.txHash);
  const blockHash = txHash && nonEmptyString(details.blockHash);
  const { executedOutcomes } = details;
  const parsed = {
    ...txHash && { txHash },
    ...blockHash && { blockHash },
    // Items are near-api-js outcomes from the sign page; only the array itself is checked.
    ...Array.isArray(executedOutcomes) && { executedOutcomes }
  };
  return {
    type: SIGN_PAGE_FAILURE_TYPES.includes(type) ? type : "Error",
    message: nonEmptyString(message) ?? "Signing failed",
    ...Object.keys(parsed).length && { payload: parsed }
  };
}
function fields(value) {
  return typeof value === "object" && value !== null ? value : {};
}
function nonEmptyString(value) {
  return typeof value === "string" && value ? value : void 0;
}

// src/executor.ts
function signingFailure(type, message, payload) {
  return { name: type, type, message, ...payload && { payload } };
}
var LOG_PREFIX = "[privy-near-connect-executor]";
var READY_TIMEOUT_MS = 3e4;
var ACCOUNT_ID_STORAGE_KEY = "privy-near-connect:account-id";
function requestWallet(metadata, payload) {
  const { signPageURL, debug = false } = metadata;
  const logger = createLogger(LOG_PREFIX, debug);
  return new Promise((resolve, reject) => {
    const popup = window.selector.open(signPageURL);
    const cleanup = () => {
      window.removeEventListener("message", handler);
      clearInterval(closedPoll);
      clearTimeout(readyTimeoutId);
    };
    const readyTimeoutId = setTimeout(() => {
      cleanup();
      popup.close();
      reject(
        signingFailure(
          "ReadyTimeoutError",
          `Timed out waiting for READY message after ${READY_TIMEOUT_MS}ms`
        )
      );
    }, READY_TIMEOUT_MS);
    const handler = (event) => {
      const msg = event.data;
      if (!msg || msg.source !== CHANNEL_SOURCE) return;
      logger.debug("Received message from sign page", event.data);
      if (msg.type === "READY") {
        clearTimeout(readyTimeoutId);
        logger.debug("Sending SIGN_REQUEST", payload);
        popup.postMessage(channelMsg.signRequest(payload));
      } else if (msg.type === "RESULT") {
        cleanup();
        resolve(msg.result);
      } else if (msg.type === "ERROR") {
        cleanup();
        const { type, message, payload: payload2 } = parseSignPageFailure(msg.error);
        reject(signingFailure(type, message, payload2));
      }
    };
    const closedPoll = setInterval(() => {
      if (popup.closed) {
        cleanup();
        reject(signingFailure("WindowClosedError", "Privy Sign window closed"));
      }
    }, 300);
    window.addEventListener("message", handler);
    popup.windowIdPromise.then((windowId) => {
      if (!windowId) {
        cleanup();
        window.dispatchEvent(new Event("popup-blocked"));
        reject(signingFailure("PopupBlockedError", "Popup blocked by the browser"));
      }
    });
  });
}
var wallet = {
  manifest: {},
  async signIn(data) {
    const accounts = await requestWallet(this.manifest.metadata, {
      kind: "signIn",
      ...data
    });
    const accountId = accounts[0]?.accountId;
    if (accountId) {
      await window.selector.storage.set(ACCOUNT_ID_STORAGE_KEY, accountId);
    }
    return accounts;
  },
  async signInAndSignMessage(data) {
    const accounts = await requestWallet(this.manifest.metadata, {
      kind: "signInAndSignMessage",
      ...data
    });
    const accountId = accounts[0]?.accountId;
    if (accountId) {
      await window.selector.storage.set(ACCOUNT_ID_STORAGE_KEY, accountId);
    }
    return accounts;
  },
  async signOut(_data) {
    createLogger(LOG_PREFIX, this.manifest.metadata.debug).debug("signOut");
    await window.selector.storage.remove(ACCOUNT_ID_STORAGE_KEY);
  },
  async getAccounts(_data) {
    const accountId = await window.selector.storage.get(ACCOUNT_ID_STORAGE_KEY);
    if (!accountId) return [];
    return [
      {
        accountId
      }
    ];
  },
  async signMessage(params) {
    return requestWallet(this.manifest.metadata, { kind: "signMessage", ...params });
  },
  async signAndSendTransaction(params) {
    return requestWallet(this.manifest.metadata, {
      kind: "signAndSendTransaction",
      ...params
    });
  },
  async signAndSendTransactions(params) {
    return requestWallet(this.manifest.metadata, {
      kind: "signAndSendTransactions",
      ...params
    });
  },
  async signDelegateActions(params) {
    return requestWallet(this.manifest.metadata, {
      kind: "signDelegateActions",
      ...params
    });
  }
};
window.selector.ready(wallet);
//# sourceMappingURL=executor.js.map
//# sourceMappingURL=executor.js.map