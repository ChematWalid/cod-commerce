import { SelectField, useFormats, useRequestKey } from '@cod/plugin-merchant-shell/shell-api';
import { BUSINESS_TIME_ZONE, dayOf, formatAmount, isolateLtr, payableMonths } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Label,
  toast,
  useLocalFormat,
} from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { MEMBERS_QUERY_KEY } from '../constants';
import type { SalaryPaymentDto, TeamMemberDto } from '../dto';
import { useUiLanguage } from '../labels';
import { displayNameOf } from '../member-view-model';
import { payMember, type PayMemberRequest, useLastSalaryPayment } from '../queries';
import { ErrorAlert, FormFooter } from './form-footer';

interface PaySalaryDialogProps {
  readonly member: TeamMemberDto | null;
  readonly onClose: () => void;
}

function usePay(memberId: string, onClose: () => void) {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const keyOf = useRequestKey();
  const readAgain = () => queryClient.invalidateQueries({ queryKey: MEMBERS_QUERY_KEY });
  return useMutation({
    mutationFn: (request: PayMemberRequest) => payMember(memberId, keyOf(request), request),
    onSuccess: async () => {
      toast.success(i18n._('team.paid'));
      await readAgain();
      onClose();
    },
    onError: readAgain,
  });
}

interface EarlierPaymentProps {
  readonly payment: SalaryPaymentDto;
  readonly monthName: string;
  readonly isPayingAgain: boolean;
  readonly onPayAgain: (isPayingAgain: boolean) => void;
}

function EarlierPayment({ payment, monthName, isPayingAgain, onPayAgain }: EarlierPaymentProps): ReactNode {
  const { i18n } = useLingui();
  const { day, money } = useFormats();
  const id = useId();
  const paid = { month: monthName, day: day(payment.paidAt) };
  return (
    <div className="grid gap-2 rounded-md border p-3 text-sm">
      <p role="status">
        {payment.amount === null
          ? i18n._('team.already-paid-hidden', paid)
          : i18n._('team.already-paid', { ...paid, amount: money(payment.amount) })}
      </p>
      <Label htmlFor={id} className="flex min-h-11 items-center gap-3">
        <Checkbox
          id={id}
          checked={isPayingAgain}
          onCheckedChange={(checked) => {
            onPayAgain(checked);
          }}
        />
        {i18n._('team.pay-again')}
      </Label>
    </div>
  );
}

function useSalaryMonths() {
  const { formatDate } = useLocalFormat();
  const [months] = useState(() => payableMonths(dayOf(new Date(), BUSINESS_TIME_ZONE)));
  const nameOf = (month: string): string => formatDate(`${month}-15`, { month: 'long', year: 'numeric' });
  return { months, nameOf };
}

function usePayForm(memberId: string, onClose: () => void) {
  const { months, nameOf } = useSalaryMonths();
  const [month, setMonth] = useState(months[0] ?? '');
  const [repeatedPaymentId, setRepeatedPaymentId] = useState<string | null>(null);
  const last = useLastSalaryPayment(memberId, month);
  const pay = usePay(memberId, onClose);
  const lastId = last.data?.id ?? null;
  return {
    month,
    monthName: nameOf(month),
    monthChoices: months.map((value) => ({ value, label: nameOf(value) })),
    earlierPayment: last.data ?? null,
    isConfirmed: last.data !== undefined && repeatedPaymentId === lastId,
    isPending: pay.isPending,
    error: pay.error ?? last.error,
    chooseMonth: (next: string) => {
      setMonth(next);
      setRepeatedPaymentId(null);
      pay.reset();
    },
    payAgain: (isPayingAgain: boolean) => {
      setRepeatedPaymentId(isPayingAgain ? lastId : null);
    },
    submit: () => {
      pay.mutate({ month, afterPaymentId: lastId });
    },
  };
}

function PayFields({ form }: { readonly form: ReturnType<typeof usePayForm> }): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <SelectField
        label={i18n._('team.salary-month')}
        value={form.month}
        disabled={form.isPending}
        choices={form.monthChoices}
        onChange={form.chooseMonth}
      />
      {form.earlierPayment !== null && (
        <EarlierPayment
          payment={form.earlierPayment}
          monthName={form.monthName}
          isPayingAgain={form.isConfirmed}
          onPayAgain={form.payAgain}
        />
      )}
      <p className="text-muted-foreground text-xs">{i18n._('team.pay-placeholder-note')}</p>
      <ErrorAlert error={form.error} />
    </>
  );
}

function PayForm({ member, onClose }: { readonly member: TeamMemberDto; readonly onClose: () => void }): ReactNode {
  const { i18n } = useLingui();
  const language = useUiLanguage();
  const form = usePayForm(member.id, onClose);
  const body =
    member.baseSalary === null
      ? i18n._('team.pay-body-hidden')
      : i18n._('team.pay-body', { amount: isolateLtr(formatAmount(member.baseSalary, language)) });
  return (
    <>
      <DialogHeader>
        <DialogTitle>{i18n._('team.pay-title', { name: displayNameOf(member) })}</DialogTitle>
        <DialogDescription>{body}</DialogDescription>
      </DialogHeader>
      <PayFields form={form} />
      <FormFooter
        submitId="team.pay-confirm"
        disabled={form.isPending || !form.isConfirmed}
        onCancel={onClose}
        onSubmit={form.submit}
      />
    </>
  );
}

/** "Pay salary": records one payment of the member's base salary for a month. */
export function PaySalaryDialog({ member, onClose }: PaySalaryDialogProps): ReactNode {
  return (
    <Dialog
      open={member !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="cod-dialog-scroll sm:max-w-md">
        {member !== null && <PayForm key={member.id} member={member} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
