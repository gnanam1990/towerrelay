"use client";

import type { BuildingUnitView } from "@/server/projection";
import { floorsDescending, unitStatus } from "./units";

type Props = {
  units: readonly BuildingUnitView[];
  selected: string | null;
  onSelect: (code: string) => void;
};

/** The table equivalent of the cutaway: the same homes, statuses and selection, readable without graphics. */
export function FloorList({ units, selected, onSelect }: Props) {
  const floors = floorsDescending(units);
  return (
    <table className="floor-list">
      <caption className="sr-only">Homes by floor with their status in the current plan</caption>
      <thead>
        <tr>
          <th scope="col">Floor</th>
          <th scope="col">Homes</th>
        </tr>
      </thead>
      <tbody>
        {floors.map((floor) => (
          <tr key={floor.floor}>
            <th scope="row" className="tabular">
              {floor.floor}
            </th>
            <td>
              <ul className="floor-units">
                {floor.units.map((unit) => {
                  const status = unitStatus(unit);
                  return (
                    <li key={unit.code}>
                      <button
                        type="button"
                        className={`unit-chip tone-${status.tone}${selected === unit.code ? " is-selected" : ""}`}
                        aria-pressed={selected === unit.code}
                        onClick={() => onSelect(unit.code)}
                      >
                        <strong>{unit.code}</strong> <span>{status.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
