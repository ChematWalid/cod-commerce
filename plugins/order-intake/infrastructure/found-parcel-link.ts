import { applyDecorators } from '@nestjs/common';
import { Check, Index, JoinColumn, ManyToOne } from 'typeorm';

export const FoundParcelConstraints = applyDecorators(
  Check('CHK_cod_order_found_parcel_of', '"foundParcelOfOrderId" <> "id"'),
  Index('cod_order_found_parcels_of', ['businessId', 'foundParcelOfOrderId'], {
    where: '"foundParcelOfOrderId" IS NOT NULL',
  }),
);

export const FoundParcelOfOrder = applyDecorators(
  ManyToOne('CodOrderEntity', { nullable: true }),
  JoinColumn([
    {
      name: 'businessId',
      referencedColumnName: 'businessId',
      foreignKeyConstraintName: 'FK_cod_order_found_parcel_of',
    },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'foundParcelOfOrderId', referencedColumnName: 'id' },
  ]),
);
