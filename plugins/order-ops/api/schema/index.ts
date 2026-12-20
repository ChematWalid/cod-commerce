import gql from 'graphql-tag';
import { orderEditAdminApiSchema } from '../edit/edit-schema';
import { orderExportAdminApiSchema } from '../order-export.schema';
import { orderListAdminApiSchema } from '../order-list.schema';
import { actionsAdminApiSchema } from './actions';
import { bulkAdminApiSchema } from './bulk';
import { clientHistoryAdminApiSchema } from './client-history';
import { customFieldsAdminApiSchema } from './custom-fields';
import { detailAdminApiSchema } from './detail';
import { discountsAdminApiSchema } from './discounts';
import { duplicateAdminApiSchema } from './duplicate';
import { settingsAdminApiSchema } from './settings';
import { timelineAdminApiSchema } from './timeline';
import { upsellAdminApiSchema } from './upsell';

/**
 * Order-ops' settings and order actions on the Admin API, the same actions as the REST routes. Ids are snowflakes as
 * `String` (ADR 0003). A colour is one of the nine `STATUS_COLORS` names and a kind `order` or `label`, both `String`,
 * checked by the shared schemas. `orderCount` is set on the `cancelReasons` list and the seed's answer only.
 */
export const orderOpsAdminApiSchema = gql`
  ${settingsAdminApiSchema}
  ${actionsAdminApiSchema}
  ${timelineAdminApiSchema}
  ${duplicateAdminApiSchema}
  ${customFieldsAdminApiSchema}
  ${orderEditAdminApiSchema}
  ${discountsAdminApiSchema}
  ${clientHistoryAdminApiSchema}
  ${detailAdminApiSchema}
  ${upsellAdminApiSchema}
  ${orderListAdminApiSchema}
  ${orderExportAdminApiSchema}
  ${bulkAdminApiSchema}
`;
