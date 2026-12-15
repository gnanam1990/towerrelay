"use client";

import type { KeyboardEvent } from "react";
import type { BuildingUnitView } from "@/server/projection";
import { floorsDescending, unitStatus } from "./units";

type Props = {
  units: readonly BuildingUnitView[];
  selected: string | null;
  onSelect: (code: string) => void;
};

const CELL_W = 64;
const CELL_H = 28;
const GAP = 4;
const LEFT = 36;
const TOP = 28;

/**
 * A flat cutaway of the building: one row per floor, one cell per home. Every cell is a
 * focusable button with a text label, and the floor list offers the same selection without SVG.
 */
export function Tower({ units, selected, onSelect }: Props) {
  const floors = floorsDescending(units);
  const columns = Math.max(...floors.map((floor) => floor.units.length), 1);
  const width = LEFT + columns * (CELL_W + GAP) + 12;
  const height = TOP + floors.length * (CELL_H + GAP) + 24;

  const handleKey = (event: KeyboardEvent<SVGGElement>, code: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(code);
    }
  };

  return (
    <svg className="tower" viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Building cutaway, one cell per home">
      <path d={`M ${LEFT - 6} ${TOP - 6} L ${width / 2 + LEFT / 2} 6 L ${width - 6} ${TOP - 6} Z`} className="tower-roof" aria-hidden="true" />
      <rect x={LEFT - 6} y={TOP - 6} width={width - LEFT} height={height - TOP - 6} rx={6} className="tower-body" aria-hidden="true" />
      {floors.map((floor, row) => {
        const y = TOP + row * (CELL_H + GAP);
        return (
          <g key={floor.floor}>
            <text x={LEFT - 12} y={y + CELL_H / 2 + 5} textAnchor="end" className="tower-floor" aria-hidden="true">
              {String(floor.floor).padStart(2, "0")}
            </text>
            {floor.units.map((unit, column) => {
              const status = unitStatus(unit);
              const x = LEFT + column * (CELL_W + GAP);
              const isSelected = selected === unit.code;
              return (
                <g
                  key={unit.code}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`${unit.code}: ${status.label}`}
                  className={`tower-unit tone-${status.tone}${isSelected ? " is-selected" : ""}`}
                  onClick={() => onSelect(unit.code)}
                  onKeyDown={(event) => handleKey(event, unit.code)}
                >
                  <rect x={x} y={y} width={CELL_W} height={CELL_H} rx={5} />
                  <text x={x + 10} y={y + CELL_H / 2 + 5} className="tower-code">
                    {unit.code}
                  </text>
                  {status.symbol ? (
                    <text x={x + CELL_W - 10} y={y + CELL_H / 2 + 5} textAnchor="end" className="tower-symbol">
                      {status.symbol}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </g>
        );
      })}
      <rect x={LEFT - 6} y={height - 18} width={width - LEFT} height={6} className="tower-ground" aria-hidden="true" />
    </svg>
  );
}
