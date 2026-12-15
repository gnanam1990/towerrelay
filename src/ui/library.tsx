import { action, createLibrary, defineAction, defineComponent, useTriggerAction } from "@openuidev/react-lang";
import { createContext, useContext } from "react";
import { z } from "zod/v4";

/** Values the host resolves from the authorized projection. Generated programs only carry references. */
export interface HostOption {
  readonly id: string;
  readonly label: string;
  readonly homes: number;
  readonly windows: string;
  readonly longest: number;
  readonly householdMinutes: number;
  readonly fits: boolean;
  readonly reason: string;
}

export interface HostData {
  readonly options: Readonly<Record<string, HostOption>>;
}

export const HostDataContext = createContext<HostData>({ options: {} });

export const reviewAction = defineAction({
  name: "Review",
  description: "Open the host confirmation step for one feasible option. Never approves by itself.",
  params: z.object({ optionId: z.string().describe("An option reference from the request") }),
});

const PlanComparison = defineComponent({
  name: "PlanComparison",
  description: "Compares authorized maintenance options by reference. The host supplies every figure.",
  props: z.object({
    optionIds: z.array(z.string()).describe("Option references to compare, primary decision first"),
    recommended: z.string().describe("The feasible option reference to put forward for review"),
    onReview: action().optional().describe("@Review with the recommended reference"),
  }),
  component: function PlanComparisonView({ props }) {
    const host = useContext(HostDataContext);
    const trigger = useTriggerAction();
    return (
      <div className="cmp">
        <ul className="cmp-rows">
          {props.optionIds.map((id) => {
            const option = host.options[id];
            if (!option) return null;
            return (
              <li key={id} className={id === props.recommended ? "cmp-row is-recommended" : "cmp-row"}>
                <span className="cmp-name">{option.label}</span>
                <span className="cmp-figure">{option.longest} min</span>
                <span className={option.fits ? "chip chip-ok" : "chip chip-blocked"}>{option.fits ? "Fits" : "Blocked"}</span>
              </li>
            );
          })}
        </ul>
        {props.onReview ? (
          <button type="button" className="pill" onClick={() => trigger("Review", undefined, props.onReview)}>
            Review {host.options[props.recommended]?.label ?? "plan"}
          </button>
        ) : null}
      </div>
    );
  },
});

const Panel = defineComponent({
  name: "Panel",
  description: "The single root of a decision panel.",
  props: z.object({
    title: z.string().describe("Short neutral heading, no names or figures"),
    blocks: z.array(PlanComparison.ref).describe("Decision blocks, primary decision first"),
  }),
  component: function PanelView({ props, renderNode }) {
    return (
      <section className="gen-panel" aria-label={props.title}>
        <h3 className="gen-title">{props.title}</h3>
        {renderNode(props.blocks)}
      </section>
    );
  },
});

export const decisionLibrary = createLibrary({
  root: "Panel",
  components: [Panel, PlanComparison],
  actions: [reviewAction],
});
