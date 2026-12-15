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
  Panel: "The single root of a decision panel.",
  PlanComparison: "Compares authorized maintenance options by reference. The host supplies every figure.",
  SlotPicker: "Shows the exact entry visits the crew asks this home to allow. The host supplies the times.",
  RecoveryCheck: "Asks one household whether service is back after the final visit.",
  NoOptions: "Says that no authorized plan fits and offers to ask the crew for new options.",
} as const;

const PlanComparisonSpec = defineComponent({ name: "PlanComparison", description: DESCRIPTIONS.PlanComparison, props: planComparisonProps, component: null });
const SlotPickerSpec = defineComponent({ name: "SlotPicker", description: DESCRIPTIONS.SlotPicker, props: slotPickerProps, component: null });
const RecoveryCheckSpec = defineComponent({ name: "RecoveryCheck", description: DESCRIPTIONS.RecoveryCheck, props: recoveryCheckProps, component: null });
const NoOptionsSpec = defineComponent({ name: "NoOptions", description: DESCRIPTIONS.NoOptions, props: noOptionsProps, component: null });

export const panelProps = z.object({
  title: z.string().describe("Short neutral heading, no names or figures"),
  blocks: z
    .array(z.union([PlanComparisonSpec.ref, SlotPickerSpec.ref, RecoveryCheckSpec.ref, NoOptionsSpec.ref]))
    .describe("Decision blocks, primary decision first"),
});

const PanelSpec = defineComponent({ name: "Panel", description: DESCRIPTIONS.Panel, props: panelProps, component: null });

export const COMPONENT_NAMES = ["Panel", "PlanComparison", "SlotPicker", "RecoveryCheck", "NoOptions"] as const;
export const ACTION_NAMES = ["Review", "PickSlot", "OpenCheck", "RequestOptions"] as const;
export const DECISION_ACTIONS = [reviewAction, pickSlotAction, openCheckAction, requestOptionsAction];

/** Renderer-free library: prompt generation and JSON schema for the parser. */
export const decisionSpec = createLibrary({
  root: "Panel",
  components: [PanelSpec, PlanComparisonSpec, SlotPickerSpec, RecoveryCheckSpec, NoOptionsSpec],
  actions: DECISION_ACTIONS,
});
