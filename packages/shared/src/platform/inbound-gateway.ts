/**
 * The inbound webhook gateway as `platform-metrics` reads it (issue 557): platform-webhooks provides it under
 * {@link INBOUND_GATEWAY_SOURCE} and the metrics plugin looks it up by that token, so neither imports the other.
 */
export interface InboundGatewaySource {
  /** How many stored webhooks wait for their handler, across businesses. */
  backlog(): Promise<number>;
  /** False while the kill switch refuses every webhook. */
  isEnabled(): Promise<boolean>;
}

/** Injection token of the {@link InboundGatewaySource}. */
export const INBOUND_GATEWAY_SOURCE = 'InboundGatewaySource';
