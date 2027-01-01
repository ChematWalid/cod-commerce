import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { type DispatchAgentView, type DispatchOrderView, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { REASON_MESSAGE_IDS } from '../model/dispatch-messages';
import { CarrierName } from './carrier-name';

interface AgentSelectProps {
  readonly label: string;
  readonly agents: readonly Pick<DispatchAgentView, 'id' | 'name'>[];
  readonly value: string;
  readonly emptyLabel: string;
  /** An entry that stands for no agent, offered first. */
  readonly none?: { readonly value: string; readonly label: string };
  readonly disabled?: boolean;
  readonly onChange: (agentId: string) => void;
}

/** A select of names, each in its own reading order: the connected delivery agents, or the store's locations. */
export function AgentSelect({ label, agents, value, emptyLabel, none, disabled, onChange }: AgentSelectProps) {
  const chosen = agents.find(({ id }) => id === value);
  const shown = chosen === undefined ? (value === none?.value ? none.label : undefined) : chosen.name;
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger aria-label={label} className="min-h-11 w-full">
        <SelectValue placeholder={emptyLabel}>
          {shown === undefined ? undefined : <CarrierName>{shown}</CarrierName>}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {none !== undefined && <SelectItem value={none.value}>{none.label}</SelectItem>}
        {agents.map(({ id, name }) => (
          <SelectItem key={id} value={id}>
            <CarrierName>{name}</CarrierName>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** An order's number and customer, on one line. */
export function OrderTitle({ order }: { readonly order: DispatchOrderView }): ReactNode {
  return (
    <p className="text-sm font-medium [overflow-wrap:anywhere]">
      <LtrRun>{order.orderNumber ?? order.id}</LtrRun>
      {' · '}
      <bdi>{order.customerName}</bdi>
    </p>
  );
}

/** Orders the read left out: named by the number the list showed, and why they are not sent. */
export function MissingOrders({ ids, numbers }: { readonly ids: readonly string[]; readonly numbers: Numbers }) {
  const { i18n } = useLingui();
  if (ids.length === 0) return null;
  return (
    <ul className="grid gap-2">
      {ids.map((id) => (
        <li key={id} className="grid gap-1 rounded-lg border p-3">
          <p className="text-sm font-medium">
            <LtrRun>{numbers[id] ?? id}</LtrRun>
          </p>
          <p className="text-destructive text-sm">{i18n._(REASON_MESSAGE_IDS.notFound)}</p>
        </li>
      ))}
    </ul>
  );
}

type Numbers = Readonly<Record<string, string | null>>;

interface DispatchChoicesProps {
  readonly orders: readonly DispatchOrderView[];
  readonly agents: readonly DispatchAgentView[];
  readonly choiceOf: (order: DispatchOrderView) => string;
  readonly onChoose: (orderId: string, agentId: string) => void;
}

/** One row per order: who it is for, what is in it and the agent that carries it. */
export function DispatchChoices({ orders, agents, choiceOf, onChoose }: DispatchChoicesProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul className="grid gap-3">
      {orders.map((order) => (
        <li key={order.id} className="grid gap-2 rounded-lg border p-3">
          <OrderTitle order={order} />
          <ul className="text-muted-foreground text-xs">
            {order.items.map((item, index) => (
              <li key={index}>
                {i18n._('carriers.dispatch-item', {
                  name: isolateName(item.label ?? '—'),
                  quantity: item.quantity,
                })}
              </li>
            ))}
          </ul>
          <AgentSelect
            label={i18n._('carriers.dispatch-agent-for', { order: isolateName(order.orderNumber ?? order.id) })}
            emptyLabel={i18n._('carriers.dispatch-agent')}
            agents={agents}
            value={choiceOf(order)}
            onChange={(agentId) => {
              onChoose(order.id, agentId);
            }}
          />
        </li>
      ))}
    </ul>
  );
}
