import { INBOUND_GATEWAY_SOURCE, type InboundGatewaySource } from '@cod/shared';
import { ModuleRef } from '@nestjs/core';

/**
 * {@link InboundGatewaySource} over whatever module provides the shared {@link INBOUND_GATEWAY_SOURCE} token
 * (platform-webhooks), looked up on each read, as for the spool.
 */
export class ModuleInboundGateway implements InboundGatewaySource {
  constructor(private readonly modules: ModuleRef) {}

  backlog(): Promise<number> {
    return this.source().backlog();
  }

  isEnabled(): Promise<boolean> {
    return this.source().isEnabled();
  }

  private source(): InboundGatewaySource {
    return this.modules.get<InboundGatewaySource>(INBOUND_GATEWAY_SOURCE, { strict: false });
  }
}
