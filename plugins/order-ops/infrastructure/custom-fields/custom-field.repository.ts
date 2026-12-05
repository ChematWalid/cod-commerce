import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { NameTakenError } from '../../domain/errors';
import type { CustomFieldRow, CustomFieldStore, NewCustomField } from '../../domain/ports/custom-field-store.port';
import { OrderCustomFieldEntity } from '../custom-field-definition.entity';
import { onUniqueViolation } from '../unique-violation';

const toRow = ({
  id,
  key,
  label,
  kind,
  options,
  required,
  active,
  sortOrder,
}: OrderCustomFieldEntity): CustomFieldRow => ({
  id,
  key,
  label,
  kind,
  options,
  required,
  active,
  sortOrder,
});

/** {@link CustomFieldStore} on `TenantRepository` (ADR 0002): business-wide rows, `storeId` null. */
@Injectable()
export class TypeOrmCustomFieldStore implements CustomFieldStore {
  private readonly fields: TenantRepository<OrderCustomFieldEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.fields = repositories.for(OrderCustomFieldEntity);
  }

  async list(scope: TenantScope): Promise<readonly CustomFieldRow[]> {
    return (await this.fields.find(scope, { order: { sortOrder: 'ASC', id: 'ASC' } })).map(toRow);
  }

  async insert(scope: TenantScope, field: NewCustomField): Promise<void> {
    const row = {
      ...field,
      options: field.options === null ? null : [...field.options],
      id: this.ids.next(),
      storeId: null,
    };
    await onUniqueViolation(this.fields.insert(scope, row), () => new NameTakenError());
  }

  async update(scope: TenantScope, id: string, field: Omit<NewCustomField, 'key'>): Promise<void> {
    const options = field.options === null ? null : [...field.options];
    await this.fields.update(scope, { id }, { ...field, options });
  }
}
