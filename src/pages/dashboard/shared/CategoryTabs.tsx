import { type Key, type ReactNode } from "react";
import { Tabs } from "@heroui/react";

export type CategoryTab<Id extends string = string> = {
  id: Id;
  label: string;
  count: number;
  attention?: boolean;
};

export function CategoryTabs<Id extends string>({
  label,
  categories,
  selected,
  onSelect,
  children,
}: {
  label: string;
  categories: readonly CategoryTab<Id>[];
  selected: Id;
  onSelect: (id: Id) => void;
  children: ReactNode;
}) {
  return (
    <Tabs
      variant="secondary"
      selectedKey={selected}
      onSelectionChange={(key: Key) => {
        const match = categories.find((category) => category.id === key);
        if (match) onSelect(match.id);
      }}
      className="cg-category-tabs min-w-0 max-w-full"
    >
      <Tabs.ListContainer className="max-w-full">
        <Tabs.List aria-label={label}>
          {categories.map((category) => {
            const needsAttention = category.attention === true && category.count > 0;
            return (
              <Tabs.Tab id={category.id} key={category.id} className="w-auto">
                {category.label}{" "}
                <span className={needsAttention
                  ? "font-semibold text-[var(--cg-warning-fg)] tabular-nums"
                  : "tabular-nums"}>
                  ({category.count})
                </span>
                {needsAttention && <span className="sr-only"> needs attention</span>}
                <Tabs.Indicator />
              </Tabs.Tab>
            );
          })}
        </Tabs.List>
      </Tabs.ListContainer>
      {categories.map((category) => (
        <Tabs.Panel id={category.id} key={category.id} className="p-0">
          {category.id === selected ? children : null}
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}
