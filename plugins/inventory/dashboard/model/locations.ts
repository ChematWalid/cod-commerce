import {
  createLocationBodySchema,
  LOCATIONS_TO_CHOOSE_MIN,
  type LocationChange,
  type LocationDetails,
  type LocationKind,
  type LocationView,
  type StockVariantView,
  type WilayaCode,
} from '@cod/shared';

export const openOf = (locations: readonly LocationView[]): readonly LocationView[] =>
  locations.filter(({ isOpen }) => isOpen);

export function choicesAmong(locations: readonly LocationView[]): readonly LocationView[] {
  const open = openOf(locations);
  return open.length < LOCATIONS_TO_CHOOSE_MIN ? [] : open;
}

export const pickedAmong = (choices: readonly LocationView[], picked: string | undefined): LocationView | undefined =>
  choices.find(({ id }) => id === picked);

export const chosenAmong = (choices: readonly LocationView[], picked: string | undefined): LocationView | undefined =>
  pickedAmong(choices, picked) ?? choices.find(({ isDefault }) => isDefault);

export const shelfAt = (
  { onHand, places }: Pick<StockVariantView, 'onHand' | 'places'>,
  location: LocationView | undefined,
): number | undefined =>
  location === undefined ? onHand : places?.find(({ locationId }) => locationId === location.id)?.quantity;

export const atLocation = <Body extends object>(
  body: Body,
  location: LocationView | undefined,
): Body & { readonly locationId?: string } => (location === undefined ? body : { ...body, locationId: location.id });

export type LocationAction = 'edit' | 'default' | 'consolidate' | 'close' | 'reopen';

export interface LocationRights {
  readonly canManage: boolean;
  readonly canMove: boolean;
}

function offeredFor(location: LocationView, locations: readonly LocationView[]): readonly LocationAction[] {
  const { isOpen, isDefault, holdsRest, shipsFromHere } = location;
  if (!isOpen) return ['edit', 'reopen'];
  const offered: (LocationAction | false)[] = [
    'edit',
    !isDefault && shipsFromHere && 'default',
    choicesAmong(locations).length > 0 && 'consolidate',
    !isDefault && !holdsRest && 'close',
  ];
  return offered.filter((action) => action !== false);
}

export const actionsOf = (
  location: LocationView,
  locations: readonly LocationView[],
  { canManage, canMove }: LocationRights,
): readonly LocationAction[] =>
  offeredFor(location, locations).filter((action) => (action === 'consolidate' ? canMove : canManage));

export const hasActions = (locations: readonly LocationView[], rights: LocationRights): boolean =>
  locations.some((location) => actionsOf(location, locations, rights).length > 0);

export const openFirst = (locations: readonly LocationView[]): readonly LocationView[] =>
  [...locations].sort((one, other) => Number(other.isOpen) - Number(one.isOpen));

export const filterableAmong = (locations: readonly LocationView[]): readonly LocationView[] =>
  locations.length < LOCATIONS_TO_CHOOSE_MIN ? [] : openFirst(locations);

export interface LocationForm {
  readonly name: string;
  readonly kind: LocationKind;
  readonly wilayaCode: WilayaCode | '';
  readonly address: string;
  readonly shipsFromHere: boolean;
}

export const emptyForm = (): LocationForm => ({
  name: '',
  kind: 'warehouse',
  wilayaCode: '',
  address: '',
  shipsFromHere: true,
});

export const formOf = ({ name, kind, wilayaCode, address, shipsFromHere }: LocationView): LocationForm => ({
  name,
  kind,
  wilayaCode: wilayaCode ?? '',
  address: address ?? '',
  shipsFromHere,
});

const candidateOf = ({ wilayaCode, address, ...form }: LocationForm): unknown => ({
  ...form,
  wilayaCode: wilayaCode === '' ? null : wilayaCode,
  address: address.trim() === '' ? null : address,
});

export function locationBodyOf(form: LocationForm): LocationDetails | null {
  const parsed = createLocationBodySchema.safeParse(candidateOf(form));
  return parsed.success ? parsed.data : null;
}

const PROBLEM_IDS: Readonly<Record<string, string>> = {
  name: 'inventory.location-name-needed',
  address: 'inventory.location-address-wrong',
};

export function locationProblemsOf(form: LocationForm): Partial<Record<'name' | 'address', string>> {
  const parsed = createLocationBodySchema.safeParse(candidateOf(form));
  if (parsed.success) return {};
  return Object.fromEntries(
    parsed.error.issues.map(({ path }) => String(path[0])).map((field) => [field, PROBLEM_IDS[field]]),
  );
}

export function locationChangeOf(location: LocationView, form: LocationForm): LocationChange | null {
  const body = locationBodyOf(form);
  if (body === null) return null;
  const changed = Object.entries(body).filter(([field, value]) => location[field as keyof LocationDetails] !== value);
  return changed.length === 0 ? null : Object.fromEntries(changed);
}

export async function runConsolidate(
  step: () => Promise<{ readonly left: number }>,
  onLeft: (left: number) => void,
): Promise<void> {
  let left: number;
  do {
    ({ left } = await step());
    onLeft(left);
  } while (left > 0);
}
