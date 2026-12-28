export interface OverdrawnWallet {
  readonly businessId: string;
  readonly walletId: string;
  readonly operationId: string;
}

export interface WalletSignals {
  overdrawn(wallet: OverdrawnWallet): void;
}
