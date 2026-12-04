/** What the order detail page may offer beyond the order's own state; the server decides (D4306, ADR 0017). */
export interface OrderDetailCapabilities {
  ban: boolean;
}
