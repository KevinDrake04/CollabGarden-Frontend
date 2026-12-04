import { AppCountySelect } from "../../components";

type CountyFilterProps = {
  options: string[];
  selected: string[];
  onChange: (counties: string[]) => void;
};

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
