// The public entry of the order intake: only the server registers the plugin; the storefront app calls its REST
// routes through the same-origin relay (ADR 0017) and never imports it.
export { OrderIntakePlugin } from './order-intake.plugin';
