import { AppCountySelect } from "../../components";
import { NJ_COUNTY_NAMES } from "../../components/maps/countyPaths";
import { NJCountyMap } from "../../components/maps/NJCountyMap";

type CountyFilterProps = {
  options: string[];
  selected: string[];
  onChange: (counties: string[]) => void;
};

export function CountyFilterRow({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (counties: string[]) => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div
        className="pointer-events-none w-[4.5rem] shrink-0 rounded-xl bg-[var(--cg-background)] p-1 lg:hidden"
        aria-hidden="true"
      >
        <NJCountyMap interactive={false} selected={selected} />
      </div>
      <div className="min-w-0 flex-1">
        <CountyFilter options={NJ_COUNTY_NAMES} selected={selected} onChange={onChange} />
      </div>
    </div>
  );
}

export function DesktopCountyMap({
  selected,
  onSelect,
  headingId,
}: {
  selected: string[];
  onSelect: (name: string) => void;
  headingId: string;
}) {
  return (
    <aside
      aria-labelledby={headingId}
      className="hidden lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1 lg:block"
    >
      <h2 id={headingId} className="sr-only">Counties</h2>
      <NJCountyMap
        selected={selected}
        emptyLabel="All counties"
        onSelect={onSelect}
      />
    </aside>
  );
}

export default function CountyFilter({ options, selected, onChange }: CountyFilterProps) {
  return (
    <AppCountySelect
      label="County"
      selectionMode="multiple"
      options={options.map((name) => ({ value: name, label: name }))}
      value={selected}
      onChange={onChange}
      clearLabel="All counties"
      placeholder="All counties"
      selectionLabel={(labels) =>
        labels.length === 0
          ? "All counties"
          : labels.length <= 2
            ? labels.join(", ")
            : `${labels.length} counties selected`
      }
    />
  );
}
