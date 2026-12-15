import { createParser } from "@openuidev/lang-core";
import { z } from "zod/v4";
import { ACTION_NAMES, decisionSpec } from "@/ui/spec";
import { AppError } from "./errors";

/** The contract preamble from 08-reference/generation.md, prepended to the generated library grammar. */
export const SYSTEM_PREAMBLE =
  "You arrange one decision panel for the supplied role and revision. Emit only a valid OpenUI Lang program in the provided grammar. " +
  "Use PlanComparison for comparison, SlotPicker for access, RecoveryCheck for recovery and NoOptions for blocked. " +
  "Use only the exact references and actions present in the request. Put the primary decision first. " +
  "Use one root, no URLs, no HTML, no inline code, no new actions and no free-text descriptions of people. " +
  "Never invent figures or decisions. If the request cannot be rendered, return an empty result so the host can fall back.";

export const MAX_PROGRAM_CHARS = 12_000;
const MAX_NODES = 40;
const MAX_DEPTH = 6;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

const viewInputSchema = z
  .object({
    revision: z.number().int().min(0),
    panel: z.enum(["comparison", "access", "recovery", "blocked"]),
    role: z.enum(["resident", "manager", "crew"]),
    allowedIds: z.array(z.string().regex(ID)).max(12).refine((ids) => new Set(ids).size === ids.length, "IDs must be unique"),
    actions: z
      .array(z.enum(["review", "pickSlot", "openCheck", "requestOptions"]))
      .max(4)
      .refine((actions) => new Set(actions).size === actions.length, "Actions must be unique"),
  })
  .strict();

export type ViewInput = z.infer<typeof viewInputSchema>;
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

export function systemPrompt(): string {
  return decisionSpec.prompt({
    preamble: SYSTEM_PREAMBLE,
    additionalRules: [
      "The request lists allowedIds in host order; the first ID is the host's primary decision.",
      "Every action argument must be one of the allowedIds and every action must be listed in actions.",
      "Never use @ToAssistant or @OpenUrl.",
    ],
  });
}

const PANEL_COMPONENTS: Readonly<Record<Panel, readonly string[]>> = {
  comparison: ["Panel", "PlanComparison"],
  access: ["Panel", "SlotPicker"],
  recovery: ["Panel", "RecoveryCheck"],
  blocked: ["Panel", "NoOptions"],
};

const ACTION_BY_KEY: Readonly<Record<ViewActionKey, (typeof ACTION_NAMES)[number]>> = {
  review: "Review",
  pickSlot: "PickSlot",
  openCheck: "OpenCheck",
  requestOptions: "RequestOptions",
};

const TITLES: Readonly<Record<Panel, string>> = {
  comparison: "Compare authorized plans",
  access: "Visits that need your answer",
  recovery: "Is your water back?",
  blocked: "No authorized plan fits",
};

function lang(value: string): string {
  return JSON.stringify(value);
}

/**
 * The deterministic program used in replay mode and as the fallback. It carries only references;
 * every figure is bound by host components.
 */
export function replayProgram(context: ViewContext): string {
  const has = (key: ViewActionKey) => context.actions.includes(key);
  const ids = context.allowedIds;
  const first = ids[0] ?? "";
  const head = `root = Panel(${lang(TITLES[context.panel])}, [main])`;
  switch (context.panel) {
    case "comparison": {
      const recommended = ids.find((id) => context.feasibleIds.includes(id)) ?? first;
      const review = has("review") && context.feasibleIds.includes(recommended) ? `, @Review(${lang(recommended)})` : "";
      return `${head}\nmain = PlanComparison([${ids.map(lang).join(", ")}], ${lang(recommended)}${review})`;
    }
    case "access":
      return `${head}\nmain = SlotPicker([${ids.map(lang).join(", ")}]${has("pickSlot") && first ? `, @PickSlot(${lang(first)})` : ""})`;
    case "recovery":
      return `${head}\nmain = RecoveryCheck(${lang(first)}${has("openCheck") ? `, @OpenCheck(${lang(first)})` : ""})`;
    case "blocked":
      return `${head}\nmain = NoOptions(${lang(first)}${has("requestOptions") ? `, @RequestOptions(${lang(first)})` : ""})`;
  }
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
    ids.forEach((id) => this.ref(id, field));
  }

  private component(node: ElementNode): void {
    const props = node.props ?? {};
    const asId = (value: unknown) => (typeof value === "string" ? value : null);
    switch (node.typeName) {
      case "Panel":
        this.text(props.title);
        break;
      case "PlanComparison":
        this.ids(props.optionIds, "optionIds");
        this.ref(props.recommended, "recommended");
        if (typeof props.recommended === "string" && !this.context.feasibleIds.includes(props.recommended)) {
          this.fail("recommended option is not feasible");
        }
        this.optionalAction(props, "onReview", "Review", asId(props.recommended));
        break;
      case "SlotPicker":
        this.ids(props.slotIds, "slotIds");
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
    this.component(value);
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
}

function toInput(context: ViewContext): ViewInput {
  return parseViewInput({
    revision: context.revision,
    panel: context.panel,
    role: context.role,
    allowedIds: [...context.allowedIds],
    actions: [...context.actions],
  });
}

/** One model call at most. Invalid or failed live output falls back to the labelled replay program. */
export async function generateView(context: ViewContext, deps: GenerateDeps): Promise<GeneratedView> {
  const input = toInput(context);
  let view: GeneratedView = { revision: input.revision, panel: input.panel, program: replayProgram(context), mode: "replay" };
  if (deps.mode === "live" && deps.live) {
    let program: string | null = null;
    try {
      program = await deps.live(systemPrompt(), JSON.stringify(input));
    } catch {
      view = { ...view, fallback: "provider_unavailable" };
    }
    if (program !== null) {
      view = validateProgram(program, context).ok ? { ...view, program, mode: "live" } : { ...view, fallback: "invalid_output" };
    }
  }
  if ((await deps.currentRevision()) !== input.revision) {
    throw new AppError("stale_revision", "The case changed while the panel was prepared. Load the latest revision.");
  }
  return view;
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
    return content.replace(/^```[a-z]*\n?|```\s*$/g, "").trim();
  };
}
