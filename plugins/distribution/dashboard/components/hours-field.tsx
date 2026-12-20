import { DISTRIBUTION_LIMITS, type WorkingRange } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { MS_PER_DAY, SUNDAY_2024_UTC, SWITCH_TARGET, WEEK_DISPLAY_ORDER } from '../constants';
import {
  type DayErrors,
  type DayForm,
  type FormErrors,
  type SettingsForm,
  withDayClosed,
} from '../model/settings-form';

const TIME_ZONES: readonly string[] = Intl.supportedValuesOf('timeZone');

interface HoursFieldProps {
  readonly form: SettingsForm;
  readonly errors: FormErrors;
  readonly disabled: boolean;
  readonly onChange: (change: Partial<SettingsForm>) => void;
}

function TimeZoneSelect({ form, errors, disabled, onChange }: HoursFieldProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const zones = TIME_ZONES.includes(form.timeZone) ? TIME_ZONES : [form.timeZone, ...TIME_ZONES];
  return (
    <div className="grid w-full gap-1 sm:w-80">
      <Label htmlFor={id}>{i18n._('distribution.time-zone')}</Label>
      <Select
        value={form.timeZone}
        disabled={disabled}
        onValueChange={(timeZone) => {
          if (timeZone !== null) onChange({ timeZone });
        }}
      >
        <SelectTrigger id={id} className="w-full" aria-invalid={errors.timeZone !== undefined} dir="ltr">
          <SelectValue>{form.timeZone}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {zones.map((zone) => (
            <SelectItem key={zone} value={zone} dir="ltr">
              {zone}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-muted-foreground text-xs">{i18n._('distribution.hours-hint')}</p>
    </div>
  );
}

interface RangeRowProps {
  readonly range: WorkingRange;
  readonly dayName: string;
  readonly index: number;
  readonly error: string | undefined;
  readonly disabled: boolean;
  readonly canRemove: boolean;
  readonly onChange: (range: WorkingRange | null) => void;
}

interface TimeInputProps {
  readonly labelId: string;
  readonly named: { readonly day: string; readonly number: number };
  readonly value: string;
  readonly errorId: string | undefined;
  readonly disabled: boolean;
  /** Focus on mount: a range just added puts the cursor in its first time, not back on the page. */
  readonly focusOnMount?: boolean;
  readonly onChange: (value: string) => void;
}

function TimeInput(props: TimeInputProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <Input
      type="time"
      dir="ltr"
      required
      autoFocus={props.focusOnMount === true}
      className="w-full px-2 sm:px-3"
      aria-label={i18n._(props.labelId, props.named)}
      aria-invalid={props.errorId !== undefined}
      aria-describedby={props.errorId}
      disabled={props.disabled}
      value={props.value}
      onChange={(event) => {
        props.onChange(event.target.value);
      }}
    />
  );
}

function RemoveRange(props: {
  readonly named: { readonly day: string; readonly number: number };
  readonly onRemove: () => void;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="col-span-3 justify-self-start sm:col-span-1"
      aria-label={i18n._('distribution.range-remove', props.named)}
      onClick={props.onRemove}
    >
      {i18n._('distribution.range-remove-short')}
    </Button>
  );
}

/** One start-to-end range of a day, with its own error linked to both times. */
function RangeError({ id, messageId }: { readonly id: string; readonly messageId: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <p id={id} className="text-destructive text-xs">
      {i18n._(messageId)}
    </p>
  );
}

function RangeRow(props: RangeRowProps): ReactNode {
  const errorId = useId();
  const named = { day: props.dayName, number: props.index + 1 };
  const linked = props.error === undefined ? undefined : errorId;
  const shared = { named, errorId: linked, disabled: props.disabled };
  return (
    <li className="grid gap-1">
      <div className="grid max-w-sm grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1 sm:max-w-none sm:gap-2 sm:grid-cols-[8rem_auto_8rem_auto]">
        <TimeInput
          {...shared}
          labelId="distribution.range-start"
          focusOnMount={props.range.start === ''}
          value={props.range.start}
          onChange={(start) => {
            props.onChange({ ...props.range, start });
          }}
        />
        <span aria-hidden="true">–</span>
        <TimeInput
          {...shared}
          labelId="distribution.range-end"
          value={props.range.end}
          onChange={(end) => {
            props.onChange({ ...props.range, end });
          }}
        />
        {props.canRemove && !props.disabled && (
          <RemoveRange
            named={named}
            onRemove={() => {
              props.onChange(null);
            }}
          />
        )}
      </div>
      {props.error !== undefined && <RangeError id={errorId} messageId={props.error} />}
    </li>
  );
}

interface DayRowProps {
  readonly day: DayForm;
  readonly dayName: string;
  readonly errors: DayErrors | undefined;
  readonly disabled: boolean;
  readonly onChange: (day: DayForm) => void;
}

/** The ranges of an open day, with the day's own message and "Add a range" while there is room. */
function DayRanges({ day, dayName, errors, disabled, onChange }: DayRowProps): ReactNode {
  const { i18n } = useLingui();
  const replace = (at: number, range: WorkingRange | null): readonly WorkingRange[] =>
    day.ranges.flatMap((current, position) => (position !== at ? [current] : range === null ? [] : [range]));
  return (
    <div className="grid justify-items-start gap-2">
      <ul className="grid gap-2">
        {day.ranges.map((range, at) => (
          <RangeRow
            // The ranges have no id: their place is their identity, and the form replaces them whole.
            key={at}
            range={range}
            dayName={dayName}
            index={at}
            error={errors?.ranges[at]}
            disabled={disabled}
            canRemove={day.ranges.length > 1}
            onChange={(next) => {
              onChange({ ...day, ranges: replace(at, next) });
            }}
          />
        ))}
      </ul>
      {errors?.day !== undefined && <p className="text-destructive text-xs">{i18n._(errors.day)}</p>}
      {!disabled && day.ranges.length < DISTRIBUTION_LIMITS.rangesPerDay && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            onChange({ ...day, ranges: [...day.ranges, { start: '', end: '' }] });
          }}
        >
          {i18n._('distribution.range-add', { day: dayName })}
        </Button>
      )}
    </div>
  );
}

function DayRow(props: DayRowProps): ReactNode {
  const { i18n } = useLingui();
  const switchId = useId();
  const { day, dayName } = props;
  return (
    <li className="grid gap-2 border-b py-3 last:border-b-0 sm:grid-cols-[10rem_1fr]">
      <div className="flex items-center justify-between gap-3 sm:justify-start">
        <Label htmlFor={switchId} className="min-w-24 font-medium">
          <bdi>{dayName}</bdi>
        </Label>
        <Switch
          id={switchId}
          className={`shrink-0 ${SWITCH_TARGET}`}
          checked={!day.closed}
          disabled={props.disabled}
          aria-label={i18n._('distribution.day-open', { day: dayName })}
          onCheckedChange={(open) => {
            props.onChange(withDayClosed(day, !open));
          }}
        />
      </div>
      {day.closed ? (
        <p className="text-muted-foreground text-sm">{i18n._('distribution.day-closed')}</p>
      ) : (
        <DayRanges {...props} />
      )}
    </li>
  );
}

/** The week's hours: a time zone and one row per day, closed or up to three ranges. Only these hours count. */
export function HoursField(props: HoursFieldProps): ReactNode {
  const { i18n } = useLingui();
  const weekday = new Intl.DateTimeFormat(i18n.locale, { weekday: 'long', timeZone: 'UTC' });
  return (
    <div className="grid gap-4">
      <TimeZoneSelect {...props} />
      <ul aria-label={i18n._('distribution.hours-list')} className="rounded-md border px-3">
        {WEEK_DISPLAY_ORDER.map((index) => {
          const day = props.form.days[index];
          if (day === undefined) return null;
          return (
            <DayRow
              key={index}
              day={day}
              dayName={weekday.format(new Date(SUNDAY_2024_UTC + index * MS_PER_DAY))}
              errors={props.errors.days[index]}
              disabled={props.disabled}
              onChange={(next) => {
                props.onChange({ days: props.form.days.map((current, at) => (at === index ? next : current)) });
              }}
            />
          );
        })}
      </ul>
    </div>
  );
}
