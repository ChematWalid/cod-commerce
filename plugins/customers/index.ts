// The public entry of customers: the server registers the plugin; an order list or page reads a buyer's ban
// standing through `BuyerStandings` (D4706).
export { CustomersPlugin } from './customers.plugin';
export { type BuyerStanding, BuyerStandings } from './application/buyer-standings.service';
