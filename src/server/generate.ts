import { createParser } from "@openuidev/lang-core";
import { z } from "zod/v4";
import { ACTION_NAMES, DECISION_ACTIONS, decisionSpec, NOTE_TONES } from "@/ui/spec";
import { AppError } from "./errors";
import type { ViewCache } from "./viewCache";

export { ViewCache } from "./viewCache";

/** The contract preamble from 08-reference/generation.md, prepended to the generated library grammar. */
export const SYSTEM_PREAMBLE =
  "You arrange one decision panel for the supplied role and revision. Emit only a valid OpenUI Lang program in the provided grammar. " +
  "Use PlanComparison for comparison, SlotPicker for access, RecoveryCheck for recovery, NoOptions for blocked and WorkSteps for work. " +
  "Use only the exact references and actions present in the request. Put the block that matters most to this person first. " +
  "Use one root, no URLs, no HTML, no inline code, no new actions and no free-text descriptions of people. " +
  "Never invent figures or decisions. If the request cannot be rendered, return an empty result so the host can fall back.";

export const MAX_PROGRAM_CHARS = 12_000;
const MAX_NODES = 40;
const MAX_DEPTH = 6;
const MAX_BLOCKS = 4;
const MAX_NOTE_CHARS = 160;
const MAX_TITLE_CHARS = 80;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

const factText = (max: number) => z.string().max(max);

/** Role-safe facts about each reference, taken from the member's own authorized projection. */
const factsSchema = z
  .object({
    phase: factText(32),
    options: z
      .array(
        z
          .object({
            id: z.string().regex(ID),
            label: factText(64),
            visits: z.number().int().min(0),
            longestMinutes: z.number().int().min(0),
            homes: z.number().int().min(0),
            fits: z.boolean(),
            reason: factText(120),
          })
          .strict(),
      )
      .max(12)
      .optional(),
    slots: z
      .array(z.object({ id: z.string().regex(ID), window: factText(64), status: z.enum(["requested", "granted", "withdrawn"]) }).strict())
      .max(12)
      .optional(),
    visits: z
      .array(z.object({ id: z.string().regex(ID), window: factText(64), state: z.enum(["pending", "started", "restored", "failed"]) }).strict())
      .max(12)
      .optional(),
    answered: z.boolean().optional(),
  })
  .strict();

const viewInputSchema = z
  .object({
    revision: z.number().int().min(0),
    panel: z.enum(["comparison", "access", "recovery", "blocked", "work"]),
    role: z.enum(["resident", "manager", "crew"]),
    allowedIds: z.array(z.string().regex(ID)).max(12).refine((ids) => new Set(ids).size === ids.length, "IDs must be unique"),
    actions: z
      .array(z.enum(["review", "pickSlot", "openCheck", "requestOptions", "work"]))
      .max(4)
      .refine((actions) => new Set(actions).size === actions.length, "Actions must be unique"),
    facts: factsSchema.optional(),
  })
  .strict();

export type ViewInput = z.infer<typeof viewInputSchema>;
export type ViewFacts = z.infer<typeof factsSchema>;
export type Panel = ViewInput["panel"];
export type ViewActionKey = ViewInput["actions"][number];

/** View input plus host-only facts the model never sees. */
export interface ViewContext extends ViewInput {
  /** Options the planner found feasible. Only these may be put forward for review. */
  readonly feasibleIds: readonly string[];
}

export interface ViewOutput {
  readonly revision: number;
  readonly panel: Panel;
  readonly program: string;
  readonly mode: "live" | "replay";
}

export type FallbackReason = "provider_unavailable" | "invalid_output";

export interface GeneratedView extends ViewOutput {
  readonly fallback?: FallbackReason;
}

export interface ValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

export function parseViewInput(raw: unknown): ViewInput {
  return viewInputSchema.parse(raw);
}

/** Library sections written for chat UIs (buttons, links, charts) that this library cannot render. */
const GENERIC_ACTION_SECTION = /## Action — Button Behavior[\s\S]*?(?=## Hoisting)/;
const GENERIC_CHOICE_RULE = /^- Choose components that best represent the content.*$/m;
const GENERIC_ACTION_HINT = /^Props typed `ActionExpression`.*$/m;

function actionSection(): string {
  const lines = DECISION_ACTIONS.map((entry) => `- @${entry.name}(${Object.keys(entry.params.shape).join(", ")}) — ${entry.description}`);
  return [
    "## Actions",
    "",
    'An action prop takes exactly one @step with exactly one reference from the request, for example @Review("SPLIT"). Steps only open a host step; the host does every write.',
    "",
    ...lines,
    "",
    "",
  ].join("\n");
}

export function systemPrompt(): string {
  const generated = decisionSpec.prompt({
    preamble: SYSTEM_PREAMBLE,
    additionalRules: [
      "The request lists allowedIds in host order; the first ID is the host's primary decision.",
      "The request's facts describe each reference. Use them to choose the title, which blocks to show, their order and the Note, but never copy figures, times or unit codes into text.",
      "A Panel holds one to four blocks: exactly one primary decision for its panel, at most one Note, and in a comparison at most one WhyBlocked listing only options that do not fit.",
      "Every action argument must be one of the allowedIds and every action must be listed in actions.",
      "Never use @ToAssistant or @OpenUrl, and never use components that are not listed above.",
    ],
  });
  return generated
    .replace(GENERIC_ACTION_HINT, "Props typed `ActionExpression` take exactly one @step from the Actions section.")
    .replace(GENERIC_ACTION_SECTION, actionSection())
    .replace(GENERIC_CHOICE_RULE, "- Choose the blocks that best fit this person's decision right now.");
}

const PRIMARY: Readonly<Record<Panel, string>> = {
  comparison: "PlanComparison",
  access: "SlotPicker",
  recovery: "RecoveryCheck",
  blocked: "NoOptions",
  work: "WorkSteps",
};

const PANEL_COMPONENTS: Readonly<Record<Panel, readonly string[]>> = {
  comparison: ["Panel", "Note", "PlanComparison", "WhyBlocked"],
  access: ["Panel", "Note", "SlotPicker"],
  recovery: ["Panel", "Note", "RecoveryCheck"],
  blocked: ["Panel", "Note", "NoOptions"],
  work: ["Panel", "Note", "WorkSteps"],
};

const ACTION_BY_KEY: Readonly<Record<ViewActionKey, (typeof ACTION_NAMES)[number]>> = {
  review: "Review",
  pickSlot: "PickSlot",
  openCheck: "OpenCheck",
  requestOptions: "RequestOptions",
  work: "Work",
};

const TITLES: Readonly<Record<Panel, string>> = {
  comparison: "Compare authorized plans",
  access: "Visits that need your answer",
  recovery: "Is your water back?",
  blocked: "No authorized plan fits",
  work: "Today's visits",
};

function lang(value: string): string {
  return JSON.stringify(value);
}

type Tone = (typeof NOTE_TONES)[number];

/** The note the replay layout shows. Plain guidance from the facts, never a figure. */
function replayNote(context: ViewContext): { text: string; tone: Tone } {
  const facts = context.facts;
  switch (context.panel) {
    case "comparison": {
      if (context.role === "crew") return { text: "Only plans marked Fits can be approved. Wait for the manager before starting work.", tone: "info" };
      const anyBlocked = context.allowedIds.some((id) => !context.feasibleIds.includes(id));
      return anyBlocked
        ? { text: "The recommended plan fits every household limit. Plans that do not fit are listed below with the reason.", tone: "ok" }
        : { text: "Every offered plan fits. Review the recommended one before anyone is notified.", tone: "ok" };
    }
    case "blocked":
      // A plan may only be waiting for entry permission, so do not claim a new option is required.
      return { text: "None of the offered plans can be used yet. A plan may only need entry to be allowed; otherwise ask the crew for a new option.", tone: "warn" };
    case "access": {
      const waiting = (facts?.slots ?? []).some((slot) => slot.status === "requested");
      return waiting
        ? { text: "The crew is waiting for your answer. Each visit is a separate answer you can change later.", tone: "info" }
        : { text: "You have answered every visit. You can still change an answer.", tone: "ok" };
    }
    case "recovery":
      return facts?.answered
        ? { text: "Thank you for answering. Tell us again if anything changes.", tone: "ok" }
        : { text: "The case stays open until every affected home answers.", tone: "info" };
    case "work":
      return facts?.phase === "Paused"
        ? { text: "Work is paused. Record the return of service before the next visit starts.", tone: "warn" }
        : { text: "Start each visit only after the previous one has service back.", tone: "info" };
  }
}

function primaryBlock(context: ViewContext): string {
  const has = (key: ViewActionKey) => context.actions.includes(key);
  const ids = context.allowedIds;
  const first = ids[0] ?? "";
  switch (context.panel) {
    case "comparison": {
      const recommended = ids.find((id) => context.feasibleIds.includes(id)) ?? first;
      const review = has("review") && context.feasibleIds.includes(recommended) ? `, @Review(${lang(recommended)})` : "";
      return `PlanComparison([${ids.map(lang).join(", ")}], ${lang(recommended)}${review})`;
    }
    case "access":
      return `SlotPicker([${ids.map(lang).join(", ")}]${has("pickSlot") && first ? `, @PickSlot(${lang(first)})` : ""})`;
    case "recovery":
      return `RecoveryCheck(${lang(first)}${has("openCheck") ? `, @OpenCheck(${lang(first)})` : ""})`;
    case "blocked":
      return `NoOptions(${lang(first)}${has("requestOptions") ? `, @RequestOptions(${lang(first)})` : ""})`;
    case "work": {
      const next = (context.facts?.visits ?? []).find((visit) => visit.state !== "restored")?.id ?? ids[ids.length - 1] ?? "";
      return `WorkSteps([${ids.map(lang).join(", ")}]${has("work") && next ? `, @Work(${lang(next)})` : ""})`;
    }
  }
}

/**
 * The deterministic program used in replay mode and as the fallback. It carries only references
 * and fixed guidance; every figure is bound by host components.
 */
export function replayProgram(context: ViewContext): string {
  const note = replayNote(context);
  const blocked = context.panel === "comparison" ? context.allowedIds.filter((id) => !context.feasibleIds.includes(id)) : [];
  const blocks = ["note", "main", ...(blocked.length > 0 ? ["why"] : [])];
  return [
    `root = Panel(${lang(TITLES[context.panel])}, [${blocks.join(", ")}])`,
    `note = Note(${lang(note.text)}, ${lang(note.tone)})`,
    `main = ${primaryBlock(context)}`,
    ...(blocked.length > 0 ? [`why = WhyBlocked([${blocked.map(lang).join(", ")}])`] : []),
  ].join("\n");
}

const URL_PATTERN = /(\w+:\/\/|www\.|javascript:|data:|<\s*\/?\s*[a-z])/i;

type ElementNode = { type: "element"; typeName: string; props: Record<string, unknown> };
type ActionNode = { k: "Comp"; name: string; args: { k: string; v: unknown }[] };

function isElement(value: unknown): value is ElementNode {
  return typeof value === "object" && value !== null && (value as { type?: unknown }).type === "element";
}

function isAction(value: unknown): value is ActionNode {
  return typeof value === "object" && value !== null && (value as { k?: unknown }).k === "Comp";
}

class ProgramChecker {
  readonly errors: string[] = [];
  private nodes = 0;
  private readonly allowed: Set<string>;
  private readonly actions: Set<string>;

  constructor(private readonly context: ViewContext) {
    this.allowed = new Set(context.allowedIds);
    this.actions = new Set(context.actions.map((key) => ACTION_BY_KEY[key]));
  }

  private fail(message: string): void {
    if (!this.errors.includes(message)) this.errors.push(message);
  }

  private ref(value: unknown, field: string): void {
    if (typeof value !== "string" || !this.allowed.has(value)) this.fail(`${field} references an unknown ID`);
  }

  private action(value: ActionNode, expectedName: string, expectedId: string | null): void {
    if (value.name !== expectedName) {
      this.fail(`action ${value.name} is not allowed here`);
      return;
    }
    if (!this.actions.has(value.name)) this.fail(`action ${value.name} was not offered`);
    const [arg, ...rest] = value.args ?? [];
    if (!arg || arg.k !== "Str" || typeof arg.v !== "string" || rest.length > 0) {
      this.fail(`action ${value.name} needs exactly one reference`);
      return;
    }
    this.ref(arg.v, `action ${value.name}`);
    if (expectedId !== null && arg.v !== expectedId) this.fail(`action ${value.name} targets a different reference`);
  }

  private optionalAction(props: Record<string, unknown>, key: string, name: string, expectedId: string | null): void {
    const value = props[key];
    if (value === undefined || value === null) return;
    if (!isAction(value)) {
      this.fail(`${key} must be a single action`);
      return;
    }
    this.action(value, name, expectedId);
  }

  private text(value: unknown): void {
    if (typeof value === "string" && URL_PATTERN.test(value)) this.fail("text contains a URL or markup");
  }

  private ids(value: unknown, field: string): void {
    const ids = Array.isArray(value) ? value : [];
    if (ids.length === 0) this.fail(`${field} needs at least one reference`);
    if (new Set(ids).size !== ids.length) this.fail(`${field} lists a reference twice`);
    ids.forEach((id) => this.ref(id, field));
  }

  /** Lists where leaving one out would hide a decision must hold every reference, in host order. */
  private allIds(value: unknown, field: string, what: string): void {
    this.ids(value, field);
    const ids = Array.isArray(value) ? value : [];
    const complete = ids.length === this.context.allowedIds.length && ids.every((id, index) => id === this.context.allowedIds[index]);
    if (!complete) this.fail(`${field} must list every ${what} in order`);
  }

  /** Short plain text the model may write. Figures stay with host components. */
  private plainText(value: unknown, kind: string, max: number): void {
    const text = typeof value === "string" ? value.trim() : "";
    if (text === "") this.fail(`${kind} needs text`);
    if (text.length > max) this.fail(`${kind} text is too long`);
    // \p{N} covers every script's digits, not only ASCII, so no time or figure slips through.
    if (/\p{N}/u.test(text)) this.fail(`${kind} text must not contain digits`);
    this.text(text);
  }

  private note(props: Record<string, unknown>): void {
    this.plainText(props.text, "note", MAX_NOTE_CHARS);
    const tone = props.tone;
    if (tone !== undefined && tone !== null && !(NOTE_TONES as readonly unknown[]).includes(tone)) this.fail("note tone is unknown");
  }

  private whyBlocked(props: Record<string, unknown>): void {
    this.ids(props.optionIds, "optionIds");
    const ids = Array.isArray(props.optionIds) ? props.optionIds : [];
    if (ids.some((id) => typeof id === "string" && this.context.feasibleIds.includes(id))) this.fail("WhyBlocked lists an option that fits");
  }

  private panel(props: Record<string, unknown>, depth: number): void {
    if (depth !== 1) this.fail("Panel must be the root");
    this.plainText(props.title, "title", MAX_TITLE_CHARS);
    const blocks = Array.isArray(props.blocks) ? props.blocks.filter(isElement) : [];
    if (blocks.length === 0 || blocks.length > MAX_BLOCKS) this.fail(`a panel holds one to ${MAX_BLOCKS} blocks`);
    const primary = PRIMARY[this.context.panel];
    if (blocks.filter((block) => block.typeName === primary).length !== 1) this.fail(`a panel needs exactly one primary ${primary}`);
    if (blocks.filter((block) => block.typeName === "Note").length > 1) this.fail("a panel holds at most one Note");
    if (blocks.filter((block) => block.typeName === "WhyBlocked").length > 1) this.fail("a panel holds at most one WhyBlocked");
  }

  private component(node: ElementNode, depth: number): void {
    const props = node.props ?? {};
    const asId = (value: unknown) => (typeof value === "string" ? value : null);
    switch (node.typeName) {
      case "Panel":
        this.panel(props, depth);
        break;
      case "Note":
        this.note(props);
        break;
      case "PlanComparison":
        this.ids(props.optionIds, "optionIds");
        this.ref(props.recommended, "recommended");
        if (typeof props.recommended === "string" && !this.context.feasibleIds.includes(props.recommended)) {
          this.fail("recommended option is not feasible");
        }
        this.optionalAction(props, "onReview", "Review", asId(props.recommended));
        break;
      case "WhyBlocked":
        this.whyBlocked(props);
        break;
      case "SlotPicker":
        this.allIds(props.slotIds, "slotIds", "slot");
        this.optionalAction(props, "onPick", "PickSlot", null);
        break;
      case "RecoveryCheck":
        this.ref(props.checkId, "checkId");
        this.optionalAction(props, "onOpen", "OpenCheck", asId(props.checkId));
        break;
      case "NoOptions":
        this.ref(props.blockedId, "blockedId");
        this.optionalAction(props, "onRequest", "RequestOptions", asId(props.blockedId));
        break;
      case "WorkSteps":
        this.allIds(props.visitIds, "visitIds", "visit");
        // Without its action the crew would see visits but no way to record work.
        if (this.actions.has("Work") && (props.onWork === undefined || props.onWork === null)) this.fail("WorkSteps needs its Work action");
        this.optionalAction(props, "onWork", "Work", null);
        break;
      default:
        this.fail(`unknown component ${node.typeName}`);
    }
  }

  visit(value: unknown, depth: number): void {
    if (Array.isArray(value)) {
      value.forEach((item) => this.visit(item, depth));
      return;
    }
    if (!isElement(value)) return;
    this.nodes += 1;
    if (this.nodes > MAX_NODES) {
      this.fail("too many nodes");
      return;
    }
    if (depth > MAX_DEPTH) {
      this.fail("nesting is too deep");
      return;
    }
    if (!PANEL_COMPONENTS[this.context.panel].includes(value.typeName)) {
      this.fail(`component ${value.typeName} is not allowed in a ${this.context.panel} panel`);
    }
    this.component(value, depth);
    for (const child of Object.values(value.props ?? {})) this.visit(child, depth + 1);
  }
}

const parser = createParser(decisionSpec.toJSONSchema(), "Panel");

/** Parses with the SDK and fails closed on anything outside the request's authority. */
export function validateProgram(program: string, context: ViewContext): ValidationResult {
  if (program.length > MAX_PROGRAM_CHARS) return { ok: false, errors: ["program exceeds the size bound"] };
  if (program.trim() === "") return { ok: false, errors: ["empty program"] };
  const parsed = parser.parse(program);
  const errors: string[] = [];
  if (parsed.meta.incomplete) errors.push("program is incomplete");
  if (parsed.meta.errors.length > 0) errors.push(...parsed.meta.errors.map((error) => `parse: ${error.code}`));
  if (parsed.meta.unresolved.length > 0) errors.push("program has unresolved references");
  if (parsed.meta.orphaned.length > 0) errors.push("program has unused statements");
  if (!parsed.root || parsed.root.typeName !== "Panel") errors.push("root must be one Panel");
  if (parsed.root) {
    const checker = new ProgramChecker(context);
    checker.visit(parsed.root, 1);
    errors.push(...checker.errors);
  }
  return { ok: errors.length === 0, errors };
}

export type LiveModel = (system: string, user: string) => Promise<string>;

export interface GenerateDeps {
  readonly mode: "live" | "replay";
  readonly live?: LiveModel;
  /** Reads the case revision again after generation; a change discards the result. */
  readonly currentRevision: () => Promise<number>;
  /** Shares one model call between identical requests. Only used in live mode. */
  readonly cache?: ViewCache;
  /** Separates cache entries per case, for example the incident ID. */
  readonly cacheScope?: string;
}

function toInput(context: ViewContext): ViewInput {
  return parseViewInput({
    revision: context.revision,
    panel: context.panel,
    role: context.role,
    allowedIds: [...context.allowedIds],
    actions: [...context.actions],
    ...(context.facts ? { facts: context.facts } : {}),
  });
}

/** One model call at most. Invalid or failed live output falls back to the labelled replay program. */
async function produceView(context: ViewContext, input: ViewInput, live: LiveModel | undefined): Promise<GeneratedView> {
  const replay: GeneratedView = { revision: input.revision, panel: input.panel, program: replayProgram(context), mode: "replay" };
  if (!live) return replay;
  let program: string;
  try {
    program = await live(systemPrompt(), JSON.stringify(input));
  } catch {
    return { ...replay, fallback: "provider_unavailable" };
  }
  return validateProgram(program, context).ok ? { ...replay, program, mode: "live" } : { ...replay, fallback: "invalid_output" };
}

export async function generateView(context: ViewContext, deps: GenerateDeps): Promise<GeneratedView> {
  const input = toInput(context);
  const live = deps.mode === "live" ? deps.live : undefined;
  const cache = live ? deps.cache : undefined;
  // The key holds everything the result depends on, so two members share an entry only when
  // their requests are identical.
  const key = `${deps.cacheScope ?? ""}|${JSON.stringify(input)}|${context.feasibleIds.join(",")}`;
  const view = cache ? await cache.run(key, () => produceView(context, input, live)) : await produceView(context, input, live);
  if ((await deps.currentRevision()) !== input.revision) {
    throw new AppError("stale_revision", "The case changed while the panel was prepared. Load the latest revision.");
  }
  return view;
}

/** Takes the first fenced block when the model wrapped its program, otherwise the whole reply. */
export function extractProgram(content: string): string {
  const fenced = /```[^\n`]*\n([\s\S]*?)```/.exec(content);
  if (fenced?.[1] !== undefined) return fenced[1].trim();
  return content.replace(/^\s*```[^\n`]*\n/, "").trim();
}

/** An OpenAI-compatible chat completion, bounded in time and size, with no tools and no retries. */
export function createLiveModel(options: { baseUrl: string; model: string; apiKey: string; timeoutMs: number }): LiveModel {
  return async (system, user) => {
    const response = await fetch(`${options.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${options.apiKey}` },
      body: JSON.stringify({ model: options.model, stream: false, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
      signal: AbortSignal.timeout(options.timeoutMs),
    });
    if (!response.ok) throw new Error(`provider status ${response.status}`);
    const declared = Number(response.headers.get("content-length") ?? "0");
    if (declared > MAX_PROGRAM_CHARS * 8) throw new Error("provider response too large");
    const raw = await response.text();
    if (raw.length > MAX_PROGRAM_CHARS * 8) throw new Error("provider response too large");
    const body = JSON.parse(raw) as { choices?: { message?: { content?: unknown } }[] };
    const content = body.choices?.[0]?.message?.content;
    if (typeof content !== "string") throw new Error("provider returned no program");
    return extractProgram(content);
  };
}
