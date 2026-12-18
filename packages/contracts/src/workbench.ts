import * as Schema from "effect/Schema";
import { IsoDateTime, MessageId, RuntimeRequestId, ThreadId } from "./baseSchemas.ts";

export class WorkbenchError extends Schema.TaggedError<WorkbenchError>()("WorkbenchError", {
  message: Schema.String,
}) {}
export const CallSnapshot = Schema.Struct({
  threadId: ThreadId,
  title: Schema.String,
  messages: Schema.Array(
    Schema.Struct({
      id: MessageId,
      role: Schema.Literals(["user", "assistant", "system"]),
      text: Schema.String,
      createdAt: IsoDateTime,
    }),
  ),
  pending: Schema.Array(Schema.Struct({ id: RuntimeRequestId, kind: Schema.String })),
});
export type CallSnapshot = typeof CallSnapshot.Type;
