import { useState, type SVGProps } from "react";
import { NJ_COUNTY_PATHS, NJ_MAP_VIEWBOX } from "./countyPaths";
import "./NJCountyMap.css";

type NJCountyMapProps = {
  selected: string[];
  onSelect?: (countyName: string) => void;
  emptyLabel?: string;
  interactive?: boolean;
};

function interactivePathProps(
  name: string,
  isSelected: boolean,
  onSelect?: (countyName: string) => void,
  onHover?: (name: string | null) => void,
  onFocusName?: (name: string | null) => void,
): SVGProps<SVGPathElement> {
  return {
    role: "button",
    tabIndex: 0,
    "aria-pressed": isSelected,
    "aria-label": `${name} County`,
    onClick: () => onSelect?.(name),
    onPointerEnter: () => onHover?.(name),
    onPointerLeave: () => onHover?.(null),
    onFocus: () => onFocusName?.(name),
    onBlur: () => onFocusName?.(null),
    onKeyDown: (event) => {
      if (event.key === " ") event.preventDefault();
      if (event.key === "Enter" && !event.repeat) onSelect?.(name);
    },
    onKeyUp: (event) => {
      if (event.key === " ") onSelect?.(name);
    },
  };
}

function CountyMapSvg({
  selected,
  interactive = false,
  onSelect,
  onHover,
  onFocus,
}: {
  selected: string[];
  interactive?: boolean;
  onSelect?: (countyName: string) => void;
  onHover?: (name: string | null) => void;
  onFocus?: (name: string | null) => void;
}) {
  return (
    <svg
      viewBox={NJ_MAP_VIEWBOX}
      role={interactive ? "group" : undefined}
      aria-label={interactive ? "New Jersey counties" : undefined}
      aria-hidden={interactive ? undefined : true}
      className="block h-auto w-full"
    >
      {NJ_COUNTY_PATHS.map((county) => {
        const isSelected = selected.includes(county.name);
        return (
          <path
            key={county.geoid}
            d={county.d}
            className={isSelected ? "nj-county is-selected" : "nj-county"}
            fillRule="evenodd"
            strokeLinejoin="round"
            strokeLinecap="round"
            {...(interactive
              ? interactivePathProps(county.name, isSelected, onSelect, onHover, onFocus)
              : {})}
          >
            {interactive ? <title>{`${county.name} County`}</title> : null}
          </path>
        );
      })}
    </svg>
  );
}

function InteractiveCountyMap({
  selected,
  onSelect,
  emptyLabel,
}: {
  selected: string[];
  onSelect?: (countyName: string) => void;
  emptyLabel: string;
}) {
  const [hoverName, setHoverName] = useState<string | null>(null);
  const [focusName, setFocusName] = useState<string | null>(null);
  const activeName = hoverName ?? focusName ?? (selected.length === 1 ? selected[0] : null);
  const label = activeName
    ? `${activeName} County`
    : selected.length > 1
      ? `${selected.length} counties selected`
      : emptyLabel;

  return (
    <div className="nj-county-map w-full">
      <p className="mb-3 min-h-6 text-center text-sm font-semibold text-[var(--cg-primary-dark)]">
        {label}
      </p>
      <div className="rounded-2xl bg-[var(--cg-background)] p-2 sm:p-3">
        <CountyMapSvg
          selected={selected}
          interactive
          onSelect={onSelect}
          onHover={setHoverName}
          onFocus={setFocusName}
        />
      </div>
    </div>
  );
}

export function NJCountyMap({
  selected,
  onSelect,
  emptyLabel = "Select a county",
  interactive = true,
}: NJCountyMapProps) {
  if (!interactive) {
    return (
      <div className="nj-county-map nj-county-map--static w-full">
        <CountyMapSvg selected={selected} />
      </div>
    );
  }

  return (
    <InteractiveCountyMap selected={selected} onSelect={onSelect} emptyLabel={emptyLabel} />
  );
}
