/** Says whether new parcels may still be sent: closing the flag stops creates, not lookups or cancels (D5404). */
export interface CreateGate {
  isOpen(storeId: string): Promise<boolean>;
}
