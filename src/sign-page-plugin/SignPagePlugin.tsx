import type Privy from '@privy-io/js-sdk-core';
import { Callout, Flex, Text, Theme } from '@radix-ui/themes';
import type { ThemeProps } from '@radix-ui/themes';
import { useEffect, useState } from 'react';

import { initSigningPage } from '@/sign-page';
import type { SignPageOptions, SignPageSession } from '@/types';
import { ApprovalScreen } from '@/sign-page-plugin/ApprovalScreen';
import { ActionButton } from '@/sign-page-plugin/components';
import { isPrivyNearWallet } from '@/signing/signer';
import { isPrivySignedOutError, NoNearWalletError, NotSignedInError } from '@/signing/errors';

/** Visual configuration for the sign-page theme and outer shell. */
export type SignPageTheme = Omit<
  ThemeProps,
  'children' | 'asChild' | 'hasBackground' | 'className' | 'style'
> & {
  /** Custom class name added to the root `<Theme>` element. */
  className?: string;
};

/** Props for the {@link SignPagePlugin} component. */
export type SignPageProps = {
  /** Initialized Privy client used to sign the incoming payload. */
  privy: Privy;
  /** Forwarded to `initSigningPage` */
  options: SignPageOptions;
  /** Theme and outer-shell configuration for the signing page. */
  theme?: SignPageTheme;
  /** Called when the user presses "Cancel" or "Reject". Defaults to closing the popup window. */
  onCancel?: () => void;
};

type Status =
  | { kind: 'waiting' }
  | { kind: 'ready'; session: SignPageSession }
  | { kind: 'signing'; session: SignPageSession }
  // The request arrived but can't be signed; Close reports `error` to the dApp.
  | { kind: 'reportable'; session: SignPageSession; error: Error }
  // Nothing left to report through: no request arrived, or signing already reported its error.
  | { kind: 'unreportable'; message: string };

/**
 * Drop-in React component that renders the signing page UI and drives the
 * opener handshake via {@link initSigningPage}. Screens are selected based on
 * the incoming payload's `kind`.
 *
 * The component wraps its output in a Radix Themes `<Theme>` element, so the
 * full Radix Themes stylesheet must be imported once in the consuming app:
 *
 * ```ts
 * import '@radix-ui/themes/styles.css';
 * import '@peerfolio/privy-near-connect/sign-page-plugin/theme.css';
 * ```
 *
 * Customize the look by passing `theme` props or by overriding the Radix
 * Themes CSS variables (`--accent-9`, `--gray-9`, etc.) through a custom
 * `theme.className`.
 *
 * @param props - Component props.
 * @returns The interactive signing page UI.
 */
export function SignPagePlugin(props: SignPageProps) {
  const { privy, options, theme, onCancel } = props;
  const accentColor = theme?.accentColor ?? 'violet';
  const grayColor = theme?.grayColor ?? 'slate';
  const radius = theme?.radius ?? 'medium';
  const scaling = theme?.scaling ?? '100%';
  const appearance = theme?.appearance ?? 'light';
  const panelBackground = theme?.panelBackground ?? 'solid';
  const [status, setStatus] = useState<Status>({ kind: 'waiting' });
  const [currentAccountId, setCurrentAccountId] = useState<string>();

  // Initialize once on mount and abort on unmount. `privy`/`options` are captured from the
  // first render; consumers pass `options` as a fresh object literal each render, so listing
  // it as a dependency would re-run the handshake on every parent re-render.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    // Wait for both the request and the sign-in check, so the approval screen never shows
    // before we know whether the visitor is signed in.
    Promise.all([initSigningPage(privy, { ...options, signal }), getSignedInUser(privy)])
      .then(([session, user]) => {
        if (signal.aborted) return;
        if (user instanceof Error) {
          setStatus({ kind: 'reportable', session, error: user });
          return;
        }
        const accountId =
          options.wallet?.address ??
          (user.linked_accounts as unknown[]).find(isPrivyNearWallet)?.address;
        if (!accountId) {
          setStatus({ kind: 'reportable', session, error: new NoNearWalletError() });
          return;
        }
        setCurrentAccountId(accountId);
        setStatus({ kind: 'ready', session });
      })
      .catch((e: Error) => {
        if (!signal.aborted) setStatus({ kind: 'unreportable', message: e.message });
      });

    return () => controller.abort();
  }, []);

  const handleApprove = () => {
    if (status.kind !== 'ready') return;
    const session = status.session;
    setStatus({ kind: 'signing', session });
    session.sign().catch((e: Error) => {
      setStatus({ kind: 'unreportable', message: e.message });
    });
  };

  const handleCancel = () => {
    if (onCancel) {
      onCancel();
      return;
    }
    window.close();
  };

  const rootClass = theme?.className ? `pnc-root ${theme.className}` : 'pnc-root';

  return (
    <Theme
      accentColor={accentColor}
      grayColor={grayColor}
      radius={radius}
      scaling={scaling}
      appearance={appearance}
      panelBackground={panelBackground}
      className={rootClass}
      hasBackground={false}
    >
      <div className="pnc-page">
        <div className="pnc-card">
          {renderBody(status, currentAccountId, handleApprove, handleCancel)}
        </div>
      </div>
    </Theme>
  );
}

function renderBody(
  status: Status,
  currentAccountId: string | undefined,
  onApprove: () => void,
  onCancel: () => void,
) {
  if (status.kind === 'waiting') {
    return (
      <Flex align="center" justify="center" p="5" flexGrow="1">
        <Text size="2" color="gray">
          Loading…
        </Text>
      </Flex>
    );
  }

  if (status.kind === 'unreportable') {
    return (
      <Flex p="4" flexGrow="1" align="center">
        <Callout.Root color="red" variant="soft" size="1" style={{ width: '100%' }}>
          <Callout.Text>{status.message}</Callout.Text>
        </Callout.Root>
      </Flex>
    );
  }

  const { session } = status;
  if (status.kind === 'reportable') {
    const { error } = status;
    return (
      <Flex p="4" flexGrow="1" direction="column" justify="center" gap="3">
        <Callout.Root color="red" variant="soft" size="1">
          <Callout.Text>{error.message}</Callout.Text>
        </Callout.Root>
        <ActionButton tone="secondary" onClick={() => session.reject(error)}>
          Close
        </ActionButton>
      </Flex>
    );
  }

  return (
    <ApprovalScreen
      payload={session.payload}
      origin={session.targetOrigin}
      currentAccountId={currentAccountId}
      isSigning={status.kind === 'signing'}
      onApprove={onApprove}
      onCancel={onCancel}
    />
  );
}

/**
 * The visitor's Privy user, or the error to report to the dApp if there isn't one. Returned rather
 * than thrown so the session survives and the dApp hears why.
 */
async function getSignedInUser(privy: Privy) {
  try {
    return (await privy.user.get()).user ?? new NotSignedInError();
  } catch (e) {
    // Privy throws, rather than returning no user, for a signed-out visitor.
    if (isPrivySignedOutError(e)) return new NotSignedInError();
    return e instanceof Error ? e : new Error(String(e));
  }
}
