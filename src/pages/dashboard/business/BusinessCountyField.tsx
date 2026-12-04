import { AppCountySelect } from "../../../components";
import { type County } from "../../../api/directory";

type CountyOption = {
  id: number;
  name: string;
};

function optionsFor(counties: County[], originalIds: number[]) {
  const options: CountyOption[] = counties.map((county) => ({
    id: county.county_id,
    name: county.name,
  }));
  for (const id of originalIds) {
    if (!options.some((option) => option.id === id)) {
      options.push({ id, name: `County ${id}` });
    }
  }
  return options;
}

export function BusinessCountyField({
  counties,
  selected,
  originalIds,
  error,
  disabled,
  onChange,
}: {
  counties: County[];
  selected: number[];
  originalIds: number[];
  error?: string;
  disabled: boolean;
  onChange: (countyIds: number[]) => void;
}) {
  const options = optionsFor(counties, originalIds);

  return (
    <AppCountySelect
      label="Counties"
      selectionMode="multiple"
      options={options.map((option) => ({ value: String(option.id), label: option.name }))}
      value={selected.map(String)}
      onChange={(ids) => onChange(ids.map(Number).filter((id) => Number.isInteger(id)))}
      placeholder="None selected."
      helper={counties.length === 0 ? "Counties could not be loaded." : undefined}
      error={error}
      disabled={disabled}
    />
  );
}
