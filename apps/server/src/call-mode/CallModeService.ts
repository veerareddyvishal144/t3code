import {
  type CallSnapshot,
  CommandId,
  MessageId,
  type ProviderApprovalDecision,
  type RuntimeRequestId,
  type ThreadId,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";

export class CallModeError extends Schema.TaggedError<CallModeError>()("CallModeError", {
  operation: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message() {
    return `Could not ${this.operation}. Open the thread to check its current status.`;
  }
}
export class CallModeService extends Context.Service<
  CallModeService,
  {
    readonly snapshot: (threadId: ThreadId) => Effect.Effect<CallSnapshot, CallModeError>;
    readonly send: (threadId: ThreadId, text: string) => Effect.Effect<void, CallModeError>;
    readonly respond: (input: {
      readonly threadId: ThreadId;
      readonly requestId: RuntimeRequestId;
      readonly decision: ProviderApprovalDecision;
      readonly feedback?: string | undefined;
    }) => Effect.Effect<void, CallModeError>;
  }
>()("t3/call-mode/CallModeService") {}
const make = Effect.gen(function* () {
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const random = yield* SecureRandom.SecureRandom;
  const snapshot = Effect.fn("CallMode.snapshot")(
    function* (threadId: ThreadId) {
      const thread = yield* projections.getThread(threadId);
      const records = yield* projections.getThreadRecords(
        threadId,
        ["messages", "runtimeRequests"],
        { recentMessageLimit: 12, runtimeRequestStatuses: ["pending"] },
      );
      return {
        threadId,
        title: thread.title,
        messages: records.messages
          .filter((m) => !m.streaming)
          .map((m) => ({
            id: m.id,
            role: m.role,
            text: m.text,
            createdAt: DateTime.formatIso(m.createdAt),
          })),
        pending: records.runtimeRequests.map((r) => ({ id: r.id, kind: r.kind })),
      };
    },
    Effect.mapError((cause) => new CallModeError({ operation: "read call conversation", cause })),
  );
  const send = Effect.fn("CallMode.send")(
    function* (threadId: ThreadId, text: string) {
      if (!text.trim()) return;
      const records = yield* projections.getThreadRecords(threadId, ["runtimeRequests"], {
        runtimeRequestStatuses: ["pending"],
      });
      if (records.runtimeRequests.length)
        return yield* new CallModeError({ operation: "send while a request needs review" });
      yield* orchestrator.dispatch({
        type: "message.dispatch",
        threadId,
        commandId: CommandId.make(yield* random.uuidV4()),
        messageId: MessageId.make(yield* random.uuidV4()),
        text,
        attachments: [],
        dispatchMode: { type: "queue_after_active" },
        createdBy: "user",
        creationSource: "mobile",
      });
    },
    Effect.mapError((cause) => new CallModeError({ operation: "send voice message", cause })),
  );
  const respond = Effect.fn("CallMode.respond")(
    function* (input: {
      readonly threadId: ThreadId;
      readonly requestId: RuntimeRequestId;
      readonly decision: ProviderApprovalDecision;
      readonly feedback?: string | undefined;
    }) {
      yield* orchestrator.dispatch({
        type: "runtime-request.respond",
        threadId: input.threadId,
        commandId: CommandId.make(yield* random.uuidV4()),
        requestId: input.requestId,
        decision: input.decision,
        ...(input.feedback ? { feedback: input.feedback } : {}),
        createdBy: "user",
        creationSource: "mobile",
      });
    },
    Effect.mapError(
      (cause) => new CallModeError({ operation: "answer the pending request", cause }),
    ),
  );
  return CallModeService.of({ snapshot, send, respond });
});
export const layer = Layer.effect(CallModeService, make);
