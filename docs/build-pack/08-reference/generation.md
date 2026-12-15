# Model contract

The sole model call renders a decision panel. Server code creates the view-input object from the role projection. No user text, names, home identifiers, credential or reason for a constraint enters the model. IDs are temporary references to host data. The input fixture shows how a manager gets three option references. Do not infer that every option is approvable.

## System prompt to prepend to generated library instructions

> You arrange one decision panel for the supplied role and revision. Emit only a valid OpenUI Lang program in the provided grammar. Use PlanComparison for comparison, SlotPicker for access, RecoveryCheck for recovery and NoOptions for blocked. Use only the exact references and actions present in the request. Put the primary decision first. Use one root, no URLs, no HTML, no inline code, no new actions and no free-text descriptions of people. Never invent figures or decisions. If the request cannot be rendered, return an empty result so the host can fall back.

## Validation order

Validate schemas/view-input.json. Append generated library grammar. Use a single request with no tools, no memory, no automatic retries after output begins and an initial 8-second timeout. Enforce a size bound before buffering. The adapter supplies the envelope in schemas/view-output.json around the resulting Lang string. Never ask the model for authority fields. Render only inert previews until the complete program or merged patch validates.

Parse with the SDK. Reject cycles, more than 40 nodes, nesting deeper than six, unknown references, illegal component combinations, custom URLs, unauthorized actions and stale revisions. Fail closed on empty output. Host components resolve values from the authorized projection. Review opens a separate confirmation step. Prevent event handlers from firing during rendering. Attach the current revision, CSRF and idempotency key at the host boundary. Never retry a mutation with a new key automatically.

The command schema is an internal discriminated union for the six critical writes. The HTTP route supplies kind, so omit kind from the wire body. Validate the combined object after injecting it. The receipt schema represents updates to existing incidents. See the design document for additional intake routes.
