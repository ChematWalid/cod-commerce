import { registerCarriersTab, registerDispatch } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { DispatchDialog } from './components/dispatch-dialog';
import { CancelParcelQuestion } from './components/cancel-parcel-question';
import { OrderParcelNotice, ParcelCheckNotice } from './components/parcel-notices';
import { ShipmentCard } from './components/shipment-card';
import { CarriersTab } from './routes/carriers-tab';

// The tab fills the Carriers tab of the shell's `delivery` leaf; delivery-pricing owns the page (D83).
registerCarriersTab(CarriersTab);
// The order pages of order-ops host these, for members with `orders.dispatch`; tracking's drawer hosts the check.
registerDispatch({ Dialog: DispatchDialog, ShipmentCard, OrderParcelNotice, CancelParcelQuestion, ParcelCheckNotice });

defineDashboardExtension({});
