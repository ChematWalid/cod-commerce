import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { CustomStatusRow } from '../domain/ports/custom-status-store.port';
import { TypeOrmCustomStatusStore } from './custom-status.repository';
import { TypeOrmOrderSettingsStore } from './order-settings.repository';

/** A business's Tracking labels (ADR 0009 §5) as tracking reads them. */
@Injectable()
export class LabelStatuses {
  constructor(
    private readonly statuses: TypeOrmCustomStatusStore,
    private readonly settings: TypeOrmOrderSettingsStore,
  ) {}

  /** The business's custom status `id` of either kind, or null. */
  find(scope: TenantScope, id: string): Promise<CustomStatusRow | null> {
    return this.statuses.find(scope, id);
  }

  /** The labels to show, by id; none while the business does not use label statuses. */
  async shown(scope: TenantScope): Promise<ReadonlyMap<string, CustomStatusRow>> {
    if (!(await this.settings.get(scope)).useLabelStatuses) return new Map();
    const labels = (await this.statuses.list(scope)).filter(({ kind }) => kind === 'label');
    return new Map(labels.map((label) => [label.id, label]));
  }
}
