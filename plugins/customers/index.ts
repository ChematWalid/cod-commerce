// The public entry of customers: the server registers the plugin; the plugin itself registers the order pages' ban
// capability on order-ops (#525), which reads a buyer's standing through `BuyerStandings` (D4706).
export { CustomersPlugin } from './customers.plugin';
export { type BuyerStanding, BuyerStandings } from './application/buyer-standings.service';
