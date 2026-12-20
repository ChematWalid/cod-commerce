// The public entry of distribution: only the server registers the plugin (P4.S4).
export { DistributionPlugin } from './distribution.plugin';
// The server's e2e drives one reclaim run with its own clock (the scheduled task reads the platform clock).
export { ReclaimService } from './application/reclaim.service';
