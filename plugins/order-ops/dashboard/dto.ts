/** A custom status as `customStatuses` returns it; `kind` and `color` are the shared names, as strings. */
export interface CustomStatusDto {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly description: string;
  readonly color: string;
  readonly isActive: boolean;
}

/** A cancel reason as `cancelReasons` returns it, with its order count over the caller's stores. */
export interface CancelReasonDto {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly askForNote: boolean;
  readonly archived: boolean;
  readonly sortOrder: number;
  readonly orderCount: number | null;
}

/** The business's two order switches. */
export interface OrderSettingsDto {
  readonly requireCancelReason: boolean;
  readonly useLabelStatuses: boolean;
}
