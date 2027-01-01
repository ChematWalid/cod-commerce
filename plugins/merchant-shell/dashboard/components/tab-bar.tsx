import { Tabs, TabsList, TabsTrigger } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { Choice } from './filter-fields';

interface TabBarProps<V extends string> {
  readonly label: string;
  readonly tabs: readonly Choice<V>[];
  readonly shown: V;
  readonly onShow: (tab: V | undefined) => void;
  readonly children?: ReactNode;
}

/** Tabs in one row that scrolls sideways on a phone. */
export function TabBar<V extends string>({ label, tabs, shown, onShow, children }: TabBarProps<V>): ReactNode {
  return (
    <Tabs
      value={shown}
      className="grid grid-cols-1 gap-4"
      onValueChange={(next: string) => {
        onShow(tabs.find(({ value }) => value === next)?.value);
      }}
    >
      <div className="max-w-full overflow-x-auto">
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
