import { toStoreId } from '@cod/shared';
import { asOperationContext, ProvisionBusinessService } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { AccountTokenService } from '../application/account-token.service';
import { AuthEmailService } from '../application/auth-email.service';
import { ChangeEmailService } from '../application/change-email.service';
import { ChangePasswordService } from '../application/change-password.service';
import { EmailVerificationService } from '../application/email-verification.service';
import { InvitedAccountService } from '../application/invited-account.service';
import { OAuthSignInService } from '../application/oauth-sign-in.service';
import { PasswordResetService } from '../application/password-reset.service';
import { RegisterMerchantService } from '../application/register-merchant.service';
import {
  ACCOUNT_IDENTITY,
  ACCOUNT_THROTTLE,
  AUTH_SIGNALS,
  BOT_CHALLENGE,
  PAYLOAD_SEALER,
  SESSION_TERMINATOR,
} from '../application/tokens';
import type { AuthSignalsPort } from '../domain/ports/auth-signals.port';
import type { BotChallengePort } from '../domain/ports/bot-challenge.port';
import type { ClockPort } from '../domain/ports/clock.port';
import type { PayloadSealerPort } from '../domain/ports/payload-sealer.port';
import type { SessionTerminatorPort } from '../domain/ports/session-terminator.port';
import { AccountThrottle } from './account-throttle';
import { EventBusAuthEmailQueue } from './auth-email-queue';
import { EmailClaimLock } from './email-claim-lock';
import { VendureAccountIdentity } from './vendure-account-identity';
import { VendureAccountSessions } from './vendure-account-sessions';
import { VendureExternalIdentity } from './vendure-external-identity';

const COMMON = [VendureAccountIdentity, AccountTokenService, AuthEmailService, AccountThrottle];
type Common = [VendureAccountIdentity, AccountTokenService, AuthEmailService, AccountThrottle];

/** What every flow service is given besides its own collaborators. */
interface FlowSettings {
  readonly dashboardUrl: () => string;
  readonly clock: ClockPort;
  readonly oauthEnabled: () => boolean;
  /** The host of the challenge page; empty while the challenge is off. */
  readonly challengeHostname: () => string;
}

type RegisterDependencies = [
  BotChallengePort,
  VendureAccountIdentity,
  EmailClaimLock,
  ProvisionBusinessService,
  AccountTokenService,
  AuthEmailService,
  OAuthSignInService,
  AuthSignalsPort,
];

function registerMerchant({ dashboardUrl, oauthEnabled, challengeHostname }: FlowSettings): Provider {
  return {
    provide: RegisterMerchantService,
    useFactory: (
      ...[challenge, identity, claims, provisioning, tokens, emails, oauth, signals]: RegisterDependencies
    ) =>
      new RegisterMerchantService({
        challenge,
        signals,
        identity,
        claims,
        provisioner: {
          provision: (ctx, command) => provisioning.provision(asOperationContext(ctx), command),
          forgetStoreHost: (store) =>
            provisioning.forgetStoreHost({ id: toStoreId(store.id), subdomain: store.subdomain }),
        },
        tokens,
        emails,
        dashboardUrl: dashboardUrl(),
        challengeHostname: challengeHostname(),
        ...(oauthEnabled() ? { oauth } : {}),
      }),
    inject: [
      BOT_CHALLENGE,
      VendureAccountIdentity,
      EmailClaimLock,
      ProvisionBusinessService,
      AccountTokenService,
      AuthEmailService,
      OAuthSignInService,
      AUTH_SIGNALS,
    ],
  };
}

function emailVerification({ dashboardUrl, clock }: FlowSettings): Provider {
  return {
    provide: EmailVerificationService,
    useFactory: (...[identity, tokens, emails, throttle]: Common) =>
      new EmailVerificationService({ identity, tokens, emails, throttle, clock, dashboardUrl: dashboardUrl() }),
    inject: COMMON,
  };
}

type ResetExtras = [
  VendureAccountSessions,
  SessionTerminatorPort,
  EventBusAuthEmailQueue,
  PayloadSealerPort,
  VendureExternalIdentity,
];

function passwordReset({ dashboardUrl, clock }: FlowSettings): Provider {
  return {
    provide: PasswordResetService,
    useFactory: (
      ...[identity, tokens, emails, throttle, sessions, terminator, queue, sealer, external]: [
        ...Common,
        ...ResetExtras,
      ]
    ) =>
      new PasswordResetService({
        identity,
        passwords: identity,
        external,
        tokens,
        emails,
        throttle,
        sessions,
        terminator,
        queue,
        sealer,
        clock,
        dashboardUrl: dashboardUrl(),
      }),
    inject: [
      ...COMMON,
      VendureAccountSessions,
      SESSION_TERMINATOR,
      EventBusAuthEmailQueue,
      PAYLOAD_SEALER,
      VendureExternalIdentity,
    ],
  };
}

const changePassword: Provider = {
  provide: ChangePasswordService,
  useFactory: (...[identity, tokens, emails, throttle, terminator]: [...Common, SessionTerminatorPort]) =>
    new ChangePasswordService({ identity, passwords: identity, tokens, emails, throttle, terminator }),
  inject: [...COMMON, SESSION_TERMINATOR],
};

function changeEmail({ dashboardUrl, clock }: FlowSettings): Provider {
  return {
    provide: ChangeEmailService,
    useFactory: (
      ...[identity, tokens, emails, throttle, claims, terminator]: [...Common, EmailClaimLock, SessionTerminatorPort]
    ) =>
      new ChangeEmailService({
        identity,
        passwords: identity,
        tokens,
        emails,
        throttle,
        claims,
        terminator,
        clock,
        dashboardUrl: dashboardUrl(),
      }),
    inject: [...COMMON, EmailClaimLock, SESSION_TERMINATOR],
  };
}

function invitedAccount({ clock }: FlowSettings): Provider {
  return {
    provide: InvitedAccountService,
    useFactory: (identity: VendureAccountIdentity, claims: EmailClaimLock) =>
      new InvitedAccountService({ identity, claims, clock }),
    inject: [VendureAccountIdentity, EmailClaimLock],
  };
}

/**
 * The Nest wiring of the verification, reset, change and invited-account services; `application/` stays free of
 * Nest.
 */
export function accountFlowProviders(settings: FlowSettings): Provider[] {
  return [
    AccountThrottle,
    VendureAccountSessions,
    { provide: ACCOUNT_IDENTITY, useExisting: VendureAccountIdentity },
    { provide: ACCOUNT_THROTTLE, useExisting: AccountThrottle },
    registerMerchant(settings),
    emailVerification(settings),
    passwordReset(settings),
    changePassword,
    changeEmail(settings),
    invitedAccount(settings),
  ];
}
