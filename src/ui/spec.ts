import { action, createLibrary, defineAction, defineComponent } from "@openuidev/lang-core";
import { z } from "zod/v4";

/*
 * The decision-panel contract without renderers. Server code (prompt, parser, validator)
 * imports this file; the React renderers in library.tsx reuse the same schemas, so the
 * model, the validator and the browser agree on one vocabulary.
 */

/** Every action only opens a host step. None of them writes anything by itself. */
export const reviewAction = defineAction({
  name: "Review",
  description: "Open the host confirmation step for one feasible option. Never approves by itself.",
  params: z.object({ optionId: z.string().describe("An option reference from the request") }),
});

export const pickSlotAction = defineAction({
  name: "PickSlot",
  description: "Open the host step to allow or withdraw one exact entry visit.",
  params: z.object({ slotId: z.string().describe("A visit reference from the request") }),
});

export const openCheckAction = defineAction({
  name: "OpenCheck",
  description: "Open the host step where a household says whether service is back.",
  params: z.object({ checkId: z.string().describe("A check reference from the request") }),
});

export const requestOptionsAction = defineAction({
  name: "RequestOptions",
  description: "Open the host step that asks the crew for new authorized options.",
  params: z.object({ blockedId: z.string().describe("The blocked case reference from the request") }),
});

export const workAction = defineAction({
  name: "Work",
  description: "Let the crew run the next permitted step for a visit. The host decides which step is allowed.",
  params: z.object({ stepId: z.string().describe("A visit reference from the request") }),
});

export const NOTE_TONES = ["info", "warn", "ok"] as const;

export const noteProps = z.object({
  text: z.string().describe("One plain sentence of guidance, at most 160 characters, no digits, times, names or unit codes"),
  tone: z.enum(NOTE_TONES).optional().describe("info, warn or ok"),
});

export const whyBlockedProps = z.object({
  optionIds: z.array(z.string()).describe("References of options that do not fit; the host supplies each reason"),
});

export const workStepsProps = z.object({
  visitIds: z.array(z.string()).describe("Visit references in work order"),
  onWork: action().optional().describe("@Work with the reference of the visit that needs the next step"),
});

export const planComparisonProps = z.object({
  optionIds: z.array(z.string()).describe("Option references to compare, primary decision first"),
  recommended: z.string().describe("The feasible option reference to put forward for review"),
  onReview: action().optional().describe("@Review with the recommended reference"),
});

export const slotPickerProps = z.object({
  slotIds: z.array(z.string()).describe("Visit references, earliest first"),
  onPick: action().optional().describe("@PickSlot with the first visit reference that needs an answer"),
});

export const recoveryCheckProps = z.object({
  checkId: z.string().describe("The check reference from the request"),
  onOpen: action().optional().describe("@OpenCheck with the check reference"),
});

export const noOptionsProps = z.object({
  blockedId: z.string().describe("The blocked case reference from the request"),
  onRequest: action().optional().describe("@RequestOptions with the blocked case reference"),
});

export const DESCRIPTIONS = {
  Panel: "The single root of a decision panel. Holds one to four blocks, with exactly one primary decision.",
  Note: "A short sentence of guidance that tells this person what matters now. Never repeats figures.",
  WhyBlocked: "Lists the options that do not fit, with the host's reason for each.",
  WorkSteps: "The crew's ordered visits. The host shows only the next permitted step for each one.",
  PlanComparison: "Compares authorized maintenance options by reference. The host supplies every figure.",
  SlotPicker: "Shows the exact entry visits the crew asks this home to allow. The host supplies the times.",
  RecoveryCheck: "Asks one household whether service is back after the final visit.",
  NoOptions: "Says that no authorized plan fits and offers to ask the crew for new options.",
} as const;

const PlanComparisonSpec = defineComponent({ name: "PlanComparison", description: DESCRIPTIONS.PlanComparison, props: planComparisonProps, component: null });
const SlotPickerSpec = defineComponent({ name: "SlotPicker", description: DESCRIPTIONS.SlotPicker, props: slotPickerProps, component: null });
const RecoveryCheckSpec = defineComponent({ name: "RecoveryCheck", description: DESCRIPTIONS.RecoveryCheck, props: recoveryCheckProps, component: null });
const NoOptionsSpec = defineComponent({ name: "NoOptions", description: DESCRIPTIONS.NoOptions, props: noOptionsProps, component: null });
const NoteSpec = defineComponent({ name: "Note", description: DESCRIPTIONS.Note, props: noteProps, component: null });
const WhyBlockedSpec = defineComponent({ name: "WhyBlocked", description: DESCRIPTIONS.WhyBlocked, props: whyBlockedProps, component: null });
const WorkStepsSpec = defineComponent({ name: "WorkSteps", description: DESCRIPTIONS.WorkSteps, props: workStepsProps, component: null });

export const panelProps = z.object({
  title: z.string().describe("Short heading for this person's decision, no names or figures"),
  blocks: z
    .array(z.union([NoteSpec.ref, PlanComparisonSpec.ref, WhyBlockedSpec.ref, SlotPickerSpec.ref, RecoveryCheckSpec.ref, NoOptionsSpec.ref, WorkStepsSpec.ref]))
    .describe("One to four blocks in reading order, exactly one primary decision"),
});

const PanelSpec = defineComponent({ name: "Panel", description: DESCRIPTIONS.Panel, props: panelProps, component: null });

export const COMPONENT_NAMES = ["Panel", "Note", "PlanComparison", "WhyBlocked", "SlotPicker", "RecoveryCheck", "NoOptions", "WorkSteps"] as const;
export const ACTION_NAMES = ["Review", "PickSlot", "OpenCheck", "RequestOptions", "Work"] as const;
export const DECISION_ACTIONS = [reviewAction, pickSlotAction, openCheckAction, requestOptionsAction, workAction];

/** Renderer-free library: prompt generation and JSON schema for the parser. */
export const decisionSpec = createLibrary({
  root: "Panel",
  components: [PanelSpec, NoteSpec, PlanComparisonSpec, WhyBlockedSpec, SlotPickerSpec, RecoveryCheckSpec, NoOptionsSpec, WorkStepsSpec],
  actions: DECISION_ACTIONS,
});
