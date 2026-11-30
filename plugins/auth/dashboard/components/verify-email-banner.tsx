import { useLingui } from '@lingui/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, toast } from '@vendure/dashboard';
import { type PropsWithChildren, type ReactNode, useEffect, useId, useReducer, useState } from 'react';
import { fetchAccountStatus, resendEmailVerification } from '../auth-operations';
import { ACCOUNT_STATUS_QUERY_KEY, VERIFY_BANNER_TEST_ID } from '../constants';
import { errorMessageId } from '../error-messages';
import { OtpForm } from './otp-form';

const timeOf = (iso: string | null): number => (iso === null ? 0 : Date.parse(iso));

/** Re-renders the moment the resend cooldown ends. */
function useCooldown(serverAvailableAt: string | null): { readonly waiting: boolean; start(iso: string): void } {
  const [localAvailableAt, setLocalAvailableAt] = useState(0);
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const until = Math.max(timeOf(serverAvailableAt), localAvailableAt);
  useEffect(() => {
    const remaining = until - Date.now();
    if (remaining <= 0) return undefined;
    const timer = setTimeout(rerender, remaining);
    return () => {
      clearTimeout(timer);
    };
  }, [until]);
  return {
    waiting: until > Date.now(),
    start: (iso) => {
      setLocalAvailableAt(timeOf(iso));
    },
  };
}

function ResendButton({ resendAvailableAt }: { readonly resendAvailableAt: string | null }): ReactNode {
  const { i18n } = useLingui();
  const cooldown = useCooldown(resendAvailableAt);
  const [pending, setPending] = useState(false);
  const resend = async (): Promise<void> => {
    setPending(true);
    try {
      cooldown.start(await resendEmailVerification());
      toast.success(i18n._('Verification email sent'));
    } catch (error: unknown) {
      toast.error(i18n._(errorMessageId(error)));
    } finally {
      setPending(false);
    }
  };
  return (
    <Button type="button" variant="outline" disabled={pending || cooldown.waiting} onClick={() => void resend()}>
      {i18n._('Resend email')}
    </Button>
  );
}

/** The code form and the resend button. Inline from `md`; on a phone shown only while `open`. */
function VerifyControls(props: {
  readonly id: string;
  readonly open: boolean;
  readonly resendAvailableAt: string | null;
}): ReactNode {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const onVerified = (): void => {
    toast.success(i18n._('Your email is verified'));
    void queryClient.invalidateQueries({ queryKey: ACCOUNT_STATUS_QUERY_KEY });
  };
  const shown = props.open ? 'flex' : 'hidden';
  return (
    <div id={props.id} className={`${shown} w-full flex-wrap items-center gap-2 max-md:order-last md:flex md:w-auto`}>
      <OtpForm onVerified={onVerified} />
      <ResendButton resendAvailableAt={props.resendAvailableAt} />
    </div>
  );
}

/** The bar's text: the title, and the explanation beside it from `lg` (read to screen readers at every width). */
function VerifyMessage(): ReactNode {
  const { i18n } = useLingui();
  return (
    <p className="min-w-0 flex-1">
      <span className="font-medium">{i18n._('Verify your email')}</span>{' '}
      <span className="text-muted-foreground sr-only lg:not-sr-only lg:inline">
        {i18n._('We sent you a link and a code. Click the link, or enter the code here.')}
      </span>
    </p>
  );
}

function DismissButton({ onDismiss }: { readonly onDismiss: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Button type="button" variant="ghost" size="icon-sm" aria-label={i18n._('Dismiss')} onClick={onDismiss}>
      <span aria-hidden>×</span>
    </Button>
  );
}

/**
 * One slim bar above the page; on a phone the code form opens on demand, so the bar stays a single line (the open form
 * is drawn on its own line after the dismiss button but read right after its toggle). Dismissed for this visit only:
 * the next sign-in asks again until the email is verified.
 */
function VerifyNotice({ resendAvailableAt }: { readonly resendAvailableAt: string | null }): ReactNode {
  const { i18n } = useLingui();
  const controlsId = useId();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <section
      data-testid={VERIFY_BANNER_TEST_ID}
      aria-label={i18n._('Verify your email')}
      className="bg-muted/50 flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2 text-sm"
    >
      <VerifyMessage />
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="md:hidden"
        aria-expanded={open}
        aria-controls={controlsId}
        onClick={() => {
          setOpen((shown) => !shown);
        }}
      >
        {i18n._('Enter code')}
      </Button>
      <VerifyControls id={controlsId} open={open} resendAvailableAt={resendAvailableAt} />
      <DismissButton
        onDismiss={() => {
          setDismissed(true);
        }}
      />
    </section>
  );
}

/** Mounted around every authenticated page; shows only to an account that still has to verify. */
export function VerifyEmailBanner({ children }: PropsWithChildren): ReactNode {
  const { data } = useQuery({ queryKey: ACCOUNT_STATUS_QUERY_KEY, queryFn: fetchAccountStatus, retry: false });
  const mustVerify = data?.verificationRequired === true && !data.emailVerified;
  return (
    <>
      {mustVerify && <VerifyNotice resendAvailableAt={data.resendAvailableAt} />}
      {children}
    </>
  );
}
