import type { CarrierAccountView, CarrierAdapter, CarrierCall, CarrierCapabilities, CarrierField } from '@cod/shared';

/** The catalogue system the fake stands in for: one with no known host, so no adapter's pace changes its rate. */
export const FAKE_SYSTEM = '48hr-2';

const field = (key: string, extra: Partial<CarrierField>): CarrierField => ({
  key,
  label: { ar: key, en: key },
  group: 'config',
  kind: 'text',
  required: false,
  maxLength: 200,
  ...extra,
});

/** A token, an optional second secret, a base URL, an optional note and an optional courier. */
export const FAKE_FORM: readonly CarrierField[] = [
  field('token', { group: 'credential', kind: 'secret', required: true }),
  field('webhookSecret', { group: 'credential', kind: 'secret' }),
  field('baseUrl', { kind: 'url', required: true }),
  field('branch', {}),
  field('courier', { kind: 'member' }),
];

const CAPABILITIES: CarrierCapabilities = {
  usesNetwork: true,
  idempotentReference: false,
  validation: false,
  ownLabel: false,
  manualStatus: false,
  undispatch: false,
  webhook: true,
  polling: true,
  prices: false,
  supportsExchange: false,
};

/** An adapter with no network behind it: it records what it was asked to check and answers as told. */
export class FakeCarrier implements CarrierAdapter {
  readonly system: string;
  readonly experimental: boolean;
  readonly capabilities: CarrierCapabilities;
  readonly form: readonly CarrierField[];
  readonly checked: CarrierAccountView[] = [];
  /** What a credential check does; it accepts by default. */
  onCheck: (account: CarrierAccountView, call: CarrierCall) => Promise<void> = () => Promise.resolve();

  constructor(
    options: {
      system?: string;
      experimental?: boolean;
      form?: readonly CarrierField[];
      capabilities?: Partial<CarrierCapabilities>;
    } = {},
  ) {
    this.system = options.system ?? FAKE_SYSTEM;
    this.experimental = options.experimental ?? false;
    this.form = options.form ?? FAKE_FORM;
    this.capabilities = { ...CAPABILITIES, ...options.capabilities };
  }

  validateCredentials(account: CarrierAccountView, call: CarrierCall): Promise<void> {
    this.checked.push(account);
    return this.onCheck(account, call);
  }

  getStatuses(): Promise<never[]> {
    return Promise.resolve([]);
  }

  parseWebhook(): never[] {
    return [];
  }

  createParcels(): Promise<never> {
    return Promise.reject(new Error('the fake carrier creates no parcel'));
  }
}
