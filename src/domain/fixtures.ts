import harbor from "../../docs/build-pack/08-reference/fixtures/harbor.json";
import type { EntryRequirement, OptionInput } from "@/server/incidents";

/** Synthetic crew options from the Harbor House fixture. Safe for the browser: no household data. */
export interface FixtureOption {
  readonly id: string;
  readonly group: string;
  readonly windows: readonly (readonly number[])[];
  readonly verifiedReturnBetween: boolean;
  readonly initial: boolean;
  readonly requiredGrants: readonly string[];
}

/** Converts a fixture option into registration input. Grant "g960" covers entry at minute 960 for the grant owner. */
export function fixtureOptionInput(option: FixtureOption, grantOwner: string = harbor.grantOwner): OptionInput {
  const entries: EntryRequirement[] = option.requiredGrants.map((grantRef) => ({ grantRef, unitCode: grantOwner, start: Number(grantRef.slice(1)) }));
  return {
    id: option.id,
    group: option.group,
    mapVersion: harbor.mapVersion,
    windows: option.windows.map(([start, end]) => [Number(start), Number(end)] as const),
    verifiedReturnBetween: option.verifiedReturnBetween,
    entries,
  };
}

export function fixtureOption(id: string): FixtureOption {
  const option = harbor.options.find((candidate) => candidate.id === id);
  if (!option) throw new Error(`Unknown fixture option ${id}`);
  return option as FixtureOption;
}


/** Every fixture option the crew can offer, in fixture order. */
export const FIXTURE_OPTIONS: readonly FixtureOption[] = harbor.options as readonly FixtureOption[];
