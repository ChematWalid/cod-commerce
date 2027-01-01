import { Tabs, TabsList, TabsTrigger } from '@vendure/dashboard';
import { type ReactNode, useEffect, useRef } from 'react';
import { scrollToShow } from '../model/scroll-into-row';
import type { Choice } from './filter-fields';

interface TabBarProps<V extends string> {
  readonly label: string;
  readonly tabs: readonly Choice<V>[];
  readonly shown: V;
  readonly onShow: (tab: V | undefined) => void;
  readonly children?: ReactNode;
}

function useShownInRow(shown: string) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tab = row.current?.querySelector('[role="tab"][aria-selected="true"]');
    if (row.current === null || !tab) return;
    const left = scrollToShow(tab.getBoundingClientRect(), row.current.getBoundingClientRect());
    row.current.scrollBy({ left, behavior: 'instant' });
  }, [shown]);
  return row;
}

/** Tabs in one row that scrolls sideways on a phone, with the open one in view. */
export function TabBar<V extends string>({ label, tabs, shown, onShow, children }: TabBarProps<V>): ReactNode {
  const row = useShownInRow(shown);
  return (
    <Tabs
      value={shown}
      className="grid grid-cols-1 gap-4"
      onValueChange={(next: string) => {
        onShow(tabs.find(({ value }) => value === next)?.value);
      }}
    >
      <div ref={row} className="max-w-full overflow-x-auto">
        <TabsList aria-label={label} className="h-auto! w-max">
          {tabs.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value} className="min-h-11">
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {children}
    </Tabs>
  );
}
