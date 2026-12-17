"use client";

import { createLibrary, defineComponent, useTriggerAction } from "@openuidev/react-lang";
import { createContext, useContext } from "react";
import type { WindowState } from "@/domain/recovery";
import {
  DECISION_ACTIONS,
  DESCRIPTIONS,
  noOptionsProps,
  noteProps,
  panelProps,
  planComparisonProps,
  recoveryCheckProps,
  slotPickerProps,
  whyBlockedProps,
  workStepsProps,
} from "./spec";

export { ACTION_NAMES, COMPONENT_NAMES } from "./spec";

/** Values the host resolves from the authorized projection. Generated programs only carry references. */
export interface HostOption {
  readonly id: string;
  readonly label: string;
  readonly homes: number;
  readonly windows: string;
  readonly longest: number;
  readonly householdMinutes: number;
  readonly visits: number;
  readonly fits: boolean;
  readonly reason: string;
}

export interface HostSlot {
  readonly id: string;
  readonly window: string;
  readonly status: "requested" | "granted" | "withdrawn";
}

export interface HostCheck {
  readonly id: string;
  readonly question: string;
  readonly answered: boolean;
}

export interface HostBlocked {
  readonly id: string;
  readonly summary: string;
}

export interface HostVisit {
  readonly id: string;
  readonly ordinal: number;
  readonly window: string;
  readonly state: WindowState;
}

export interface HostData {
  readonly options: Readonly<Record<string, HostOption>>;
  readonly slots: Readonly<Record<string, HostSlot>>;
  readonly checks: Readonly<Record<string, HostCheck>>;
  readonly blocked: Readonly<Record<string, HostBlocked>>;
  /** The crew's visits, once a plan is approved. */
  readonly visits?: Readonly<Record<string, HostVisit>>;
  /** True while the job is paused; no visit may start. */
  readonly workPaused?: boolean;
}

/** The crew steps a WorkSteps button may send; the host's work command checks each again. */
export const WORK_STEPS = ["start", "restored", "pause", "complete"] as const;
export type WorkStep = (typeof WORK_STEPS)[number];

export const EMPTY_HOST: HostData = { options: {}, slots: {}, checks: {}, blocked: {} };
export const HostDataContext = createContext<HostData>(EMPTY_HOST);

function fmt(value: number): string {
  return new Intl.NumberFormat("en-IN").format(value);
}

const PlanComparison = defineComponent({
  name: "PlanComparison",
  description: DESCRIPTIONS.PlanComparison,
  props: planComparisonProps,
  component: function PlanComparisonView({ props }) {
    const host = useContext(HostDataContext);
    const trigger = useTriggerAction();
    const recommended = host.options[props.recommended];
    const cheapest = Math.min(...props.optionIds.map((id) => host.options[id]?.householdMinutes ?? Number.POSITIVE_INFINITY));
    return (
      <div className="cmp">
        <ul className="cmp-rows">
          {props.optionIds.map((id) => {
            const option = host.options[id];
            if (!option) return null;
            return (
              <li key={id} className={id === props.recommended ? "cmp-row is-recommended" : "cmp-row"}>
                <span className="cmp-name">
                  <strong>{option.label}</strong>
                  <span className="muted tabular">{option.windows}</span>
                </span>
                <span className="cmp-figure tabular">{option.longest} min longest</span>
                <span className={option.fits ? "chip chip-ok" : "chip chip-blocked"}>
                  <span aria-hidden="true">{option.fits ? "✓" : "✕"}</span> {option.fits ? "Fits" : "Blocked"}
                </span>
                {!option.fits && option.reason ? <span className="cmp-reason muted">{option.reason}</span> : null}
              </li>
            );
          })}
        </ul>
        {recommended ? (
          <p className="cmp-summary tabular">
            {recommended.homes} homes · {fmt(recommended.householdMinutes)} home-minutes
            {Number.isFinite(cheapest) && recommended.householdMinutes > cheapest ? ` · ${fmt(recommended.householdMinutes - cheapest)} more than the shortest single plan` : ""}
          </p>
        ) : null}
        {props.onReview && recommended?.fits ? (
          <button type="button" className="pill" onClick={() => trigger("Review", undefined, props.onReview)}>
            Review {recommended.label.toLowerCase()}
          </button>
        ) : null}
      </div>
    );
  },
});

const SlotPicker = defineComponent({
  name: "SlotPicker",
  description: DESCRIPTIONS.SlotPicker,
  props: slotPickerProps,
  component: function SlotPickerView({ props }) {
    const host = useContext(HostDataContext);
    const trigger = useTriggerAction();
    return (
      <ul className="slot-list">
        {props.slotIds.map((id) => {
          const slot = host.slots[id];
          if (!slot) return null;
          const label = slot.status === "granted" ? "Allowed" : slot.status === "withdrawn" ? "Withdrawn" : "Awaiting your answer";
          return (
            <li key={id} className="slot-row">
              <span className="tabular">{slot.window}</span>
              <span className={`chip chip-${slot.status}`}>{label}</span>
              {props.onPick ? (
                <button type="button" className="pill pill-quiet" onClick={() => trigger("PickSlot", undefined, { steps: [{ type: "custom_action", name: "PickSlot", params: { slotId: id } }] })}>
                  {slot.status === "granted" ? "Change" : "Answer"} <span className="sr-only">for {slot.window}</span>
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    );
  },
});

const RecoveryCheck = defineComponent({
  name: "RecoveryCheck",
  description: DESCRIPTIONS.RecoveryCheck,
  props: recoveryCheckProps,
  component: function RecoveryCheckView({ props }) {
    const host = useContext(HostDataContext);
    const trigger = useTriggerAction();
    const check = host.checks[props.checkId];
    if (!check) return null;
    return (
      <div className="recovery">
        <p>{check.question}</p>
        {props.onOpen ? (
          <button type="button" className="pill" onClick={() => trigger("OpenCheck", undefined, props.onOpen)}>
            {check.answered ? "Change my answer" : "Answer now"}
          </button>
        ) : null}
      </div>
    );
  },
});

const NoOptions = defineComponent({
  name: "NoOptions",
  description: DESCRIPTIONS.NoOptions,
  props: noOptionsProps,
  component: function NoOptionsView({ props }) {
    const host = useContext(HostDataContext);
    const trigger = useTriggerAction();
    const blocked = host.blocked[props.blockedId];
    if (!blocked) return null;
    return (
      <div className="blocked">
        <p>
          <span className="chip chip-blocked">
            <span aria-hidden="true">✕</span> No plan fits
          </span>
        </p>
        <p>{blocked.summary}</p>
        {props.onRequest ? (
          <button type="button" className="pill" onClick={() => trigger("RequestOptions", undefined, props.onRequest)}>
            Ask crew for new options
          </button>
        ) : null}
      </div>
    );
  },
});

const TONE_SYMBOL = { info: "i", warn: "!", ok: "✓" } as const;

const Note = defineComponent({
  name: "Note",
  description: DESCRIPTIONS.Note,
  props: noteProps,
  component: function NoteView({ props }) {
    const tone = props.tone ?? "info";
    return (
      <p className={`gen-note gen-note-${tone}`}>
        <span className="gen-note-mark" aria-hidden="true">
          {TONE_SYMBOL[tone]}
        </span>
        <span>{props.text}</span>
      </p>
    );
  },
});

const WhyBlocked = defineComponent({
  name: "WhyBlocked",
  description: DESCRIPTIONS.WhyBlocked,
  props: whyBlockedProps,
  component: function WhyBlockedView({ props }) {
    const host = useContext(HostDataContext);
    const rows = props.optionIds.map((id) => host.options[id]).filter((option): option is HostOption => option !== undefined && !option.fits);
    if (rows.length === 0) return null;
    return (
      <ul className="why-list" aria-label="Why other plans are blocked">
        {rows.map((option) => (
          <li key={option.id}>
            <strong>{option.label}</strong> <span className="muted">· {option.reason || "Not usable yet"}</span>
          </li>
        ))}
      </ul>
    );
  },
});

const VISIT_STATE: Readonly<Record<WindowState, { symbol: string; label: string }>> = {
  pending: { symbol: "•", label: "Not started" },
  started: { symbol: "▶", label: "In progress" },
  restored: { symbol: "✓", label: "Service returned" },
  failed: { symbol: "✕", label: "Service did not return · paused" },
};

const WorkSteps = defineComponent({
  name: "WorkSteps",
  description: DESCRIPTIONS.WorkSteps,
  props: workStepsProps,
  component: function WorkStepsView({ props }) {
    const host = useContext(HostDataContext);
    const trigger = useTriggerAction();
    // Order and uniqueness come from the host, so a reordered or repeated list cannot move the next step.
    const listed = new Set(props.visitIds);
    const visits = Object.values(host.visits ?? {})
      .filter((visit) => listed.has(visit.id))
      .sort((a, b) => a.ordinal - b.ordinal);
    const next = visits.find((visit) => visit.state !== "restored");
    const last = visits[visits.length - 1];
    const allReturned = visits.length > 0 && visits.every((visit) => visit.state === "restored");
    const paused = host.workPaused === true;
    const send = (visit: HostVisit, work: WorkStep) => trigger("Work", undefined, { steps: [{ type: "custom_action", name: "Work", params: { stepId: visit.id, work } }] });
    const canAct = props.onWork !== undefined && props.onWork !== null;
    return (
      <div className="work-steps">
        <ol className="plain-list work-list">
          {visits.map((visit) => {
            const text = VISIT_STATE[visit.state];
            return (
              <li key={visit.id} className={`work-row state-${visit.state}`}>
                <span className="tabular">
                  <strong>Visit {visit.ordinal + 1}</strong> · {visit.window}
                  <span className="work-state">
                    <span aria-hidden="true">{text.symbol}</span> {text.label}
                  </span>
                </span>
                {canAct ? (
                  <span className="work-actions">
                    {next?.id === visit.id && visit.state === "pending" ? (
                      <button type="button" className="pill" disabled={paused} onClick={() => send(visit, "start")}>
                        Start visit {visit.ordinal + 1}
                      </button>
                    ) : null}
                    {visit.state === "started" || visit.state === "failed" ? (
                      <button type="button" className="pill" onClick={() => send(visit, "restored")}>
                        Service returned
                      </button>
                    ) : null}
                    {visit.state === "started" ? (
                      <button type="button" className="pill pill-danger" onClick={() => send(visit, "pause")}>
                        No return · pause
                      </button>
                    ) : null}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
        {canAct && allReturned && last ? (
          <button type="button" className="pill" onClick={() => send(last, "complete")}>
            Mark the job complete
          </button>
        ) : null}
      </div>
    );
  },
});

const Panel = defineComponent({
  name: "Panel",
  description: DESCRIPTIONS.Panel,
  props: panelProps,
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
  components: [Panel, Note, PlanComparison, WhyBlocked, SlotPicker, RecoveryCheck, NoOptions, WorkSteps],
  actions: DECISION_ACTIONS,
});
