"use client";

import { Renderer, type ActionEvent } from "@openuidev/react-lang";
import { ACTION_NAMES, decisionLibrary, HostDataContext, WORK_STEPS, type HostData, type WorkStep } from "./library";

export type DecisionActionName = (typeof ACTION_NAMES)[number];

export interface DecisionAction {
  readonly name: DecisionActionName;
  readonly id: string;
  /** Only for Work: the crew step the host should run for this visit. */
  readonly work?: WorkStep;
}

export interface DecisionView {
  readonly revision: number;
  readonly panel: "comparison" | "access" | "recovery" | "blocked" | "work";
  readonly program: string;
  readonly mode: "live" | "replay";
}

type Props = {
  view: DecisionView | null;
  host: HostData;
  onAction: (action: DecisionAction) => void;
  /** A newer revision is loading: keep this panel visible but read-only. */
  updating?: boolean;
};

const ID_KEYS = ["optionId", "slotId", "checkId", "blockedId", "stepId"] as const;

/** Narrows a renderer event to one of our actions with a single reference; anything else is dropped. */
function toDecisionAction(event: ActionEvent): DecisionAction | null {
  const name = (ACTION_NAMES as readonly string[]).includes(event.type) ? (event.type as DecisionActionName) : null;
  const params = (event.params ?? {}) as Record<string, unknown>;
  const id = ID_KEYS.map((key) => params[key]).find((value): value is string => typeof value === "string");
  if (!name || !id) return null;
  if (name !== "Work") return { name, id };
  const work = (WORK_STEPS as readonly unknown[]).includes(params.work) ? (params.work as WorkStep) : null;
  return work ? { name, id, work } : null;
}

/** The fixed host shell around the generated program: disclosure label, revision and bound values. */
export function DecisionPanel({ view, host, onAction, updating = false }: Props) {
  if (!view) {
    return (
      <div className="decision-shell" aria-busy="true">
        <p role="status" className="muted">
          Preparing the decision panel…
        </p>
        <div className="skeleton" />
        <div className="skeleton short" />
      </div>
    );
  }
  return (
    <div className="decision-shell">
      <p className="mode-label">
        <span className="chip chip-quiet">{view.mode === "live" ? "Generated live · live data" : "Replay layout · live data"}</span>
        <span className="muted tabular">Revision {view.revision}</span>
        {updating ? (
          <span role="status" className="muted small">
            Updating…
          </span>
        ) : null}
      </p>
      <div data-testid="decision-body" className={updating ? "decision-body is-updating" : "decision-body"} aria-busy={updating}>
        <HostDataContext.Provider value={host}>
          <Renderer
            response={view.program}
            library={decisionLibrary}
            isStreaming={false}
            onAction={(event) => {
              const action = toDecisionAction(event);
              if (action && !updating) onAction(action);
            }}
          />
        </HostDataContext.Provider>
      </div>
      <details className="lang-source">
        <summary>View OpenUI Lang</summary>
        <pre data-testid="openui-source">
          <code>{view.program}</code>
        </pre>
      </details>
    </div>
  );
}
