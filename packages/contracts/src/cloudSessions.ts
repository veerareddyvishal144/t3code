import { IsoDateTime } from "./baseSchemas.ts";
import * as Schema from "effect/Schema";
import { TrimmedNonEmptyString, NonBlankString, ThreadId, ProjectId } from "./baseSchemas.ts";

const makeCloudSessionId = () => {
  const CloudSessionId = TrimmedNonEmptyString.pipe(Schema.brand("CloudSessionId"));
  type CloudSessionId = typeof CloudSessionId.Type;
  return { CloudSessionId, type: undefined as unknown as CloudSessionId };
};
export const { CloudSessionId } = makeCloudSessionId();
export type CloudSessionId = typeof CloudSessionId.Type;

export const CloudSessionProvider = Schema.Literals(["claude", "codex", "cursor", "grok"]);
export type CloudSessionProvider = typeof CloudSessionProvider.Type;

export const CloudSessionStatus = Schema.Literals([
  "unknown",
  "starting",
  "running",
  "waiting",
  "completed",
  "failed",
  "cancelled",
]);
export type CloudSessionStatus = typeof CloudSessionStatus.Type;

export const CloudSessionCost = Schema.Struct({
  amount: Schema.Number,
  currency: Schema.optionalKey(NonBlankString),
});
export type CloudSessionCost = typeof CloudSessionCost.Type;

export const CloudSession = Schema.Struct({
  id: CloudSessionId,
  provider: CloudSessionProvider,
  status: CloudSessionStatus,
  remoteSessionId: Schema.NullOr(NonBlankString),
  threadId: Schema.NullOr(ThreadId),
  projectId: Schema.NullOr(ProjectId),
  task: TrimmedNonEmptyString,
  model: Schema.optional(NonBlankString),
  branchName: Schema.optional(Schema.NullOr(NonBlankString)),
  repoPath: Schema.optional(Schema.NullOr(NonBlankString)),
  startedAt: IsoDateTime,
  completedAt: Schema.optional(Schema.NullOr(IsoDateTime)),
  cost: Schema.optional(Schema.NullOr(CloudSessionCost)),
  tokensUsed: Schema.optional(Schema.Number),
  prUrl: Schema.optional(Schema.NullOr(NonBlankString)),
  lastMessage: Schema.optional(Schema.NullOr(NonBlankString)),
  failureReason: Schema.optional(Schema.NullOr(NonBlankString)),
});
export type CloudSession = typeof CloudSession.Type;

// -- Events --

const CloudSessionEventBase = Schema.Struct({
  sessionId: CloudSessionId,
  provider: CloudSessionProvider,
  occurredAt: IsoDateTime,
});

export const CloudSessionStartedEvent = Schema.Struct({
  ...CloudSessionEventBase.fields,
  type: Schema.Literal("cloud-session.started"),
  task: TrimmedNonEmptyString,
  model: Schema.optional(NonBlankString),
  remoteSessionId: Schema.NullOr(NonBlankString),
});

export const CloudSessionUpdatedEvent = Schema.Struct({
  ...CloudSessionEventBase.fields,
  type: Schema.Literal("cloud-session.updated"),
  status: CloudSessionStatus,
  tokensUsed: Schema.optional(Schema.Number),
  cost: Schema.optional(Schema.NullOr(CloudSessionCost)),
  lastMessage: Schema.optional(Schema.NullOr(NonBlankString)),
});

export const CloudSessionCompletedEvent = Schema.Struct({
  ...CloudSessionEventBase.fields,
  type: Schema.Literal("cloud-session.completed"),
  branchName: Schema.optional(Schema.NullOr(NonBlankString)),
  prUrl: Schema.optional(Schema.NullOr(NonBlankString)),
  cost: Schema.optional(Schema.NullOr(CloudSessionCost)),
  tokensUsed: Schema.optional(Schema.Number),
});

export const CloudSessionFailedEvent = Schema.Struct({
  ...CloudSessionEventBase.fields,
  type: Schema.Literal("cloud-session.failed"),
  reason: TrimmedNonEmptyString,
});

export const CloudSessionEvent = Schema.Union([
  CloudSessionStartedEvent,
  CloudSessionUpdatedEvent,
  CloudSessionCompletedEvent,
  CloudSessionFailedEvent,
]);
export type CloudSessionEvent = typeof CloudSessionEvent.Type;

// -- Commands --

export const CloudSessionStartCommand = Schema.Struct({
  type: Schema.Literal("start"),
  provider: CloudSessionProvider,
  task: TrimmedNonEmptyString,
  model: Schema.optional(NonBlankString),
  repoPath: Schema.optional(NonBlankString),
  branchName: Schema.optional(NonBlankString),
  allowedTools: Schema.optional(Schema.Array(NonBlankString)),
});
export type CloudSessionStartCommand = typeof CloudSessionStartCommand.Type;

export const CloudSessionSteerCommand = Schema.Struct({
  type: Schema.Literal("steer"),
  sessionId: CloudSessionId,
  message: TrimmedNonEmptyString,
});

export const CloudSessionStopCommand = Schema.Struct({
  type: Schema.Literal("stop"),
  sessionId: CloudSessionId,
});

export const CloudSessionTeleportCommand = Schema.Struct({
  type: Schema.Literal("teleport"),
  sessionId: CloudSessionId,
});

export const CloudSessionCommand = Schema.Union([
  CloudSessionStartCommand,
  CloudSessionSteerCommand,
  CloudSessionStopCommand,
  CloudSessionTeleportCommand,
]);
export type CloudSessionCommand = typeof CloudSessionCommand.Type;

// -- RPC --

export const CloudSessionListRequest = Schema.Struct({
  provider: Schema.optional(CloudSessionProvider),
  status: Schema.optional(Schema.Literals(["active", "completed", "all"])),
  limit: Schema.optional(Schema.Number),
});
export type CloudSessionListRequest = typeof CloudSessionListRequest.Type;

export const CloudSessionListResponse = Schema.Struct({
  sessions: Schema.Array(CloudSession),
  totalCount: Schema.Number,
});
export type CloudSessionListResponse = typeof CloudSessionListResponse.Type;

export const CloudSessionTeleportResponse = Schema.Struct({
  sessionId: CloudSessionId,
  localBranch: NonBlankString,
  worktreePath: Schema.optional(NonBlankString),
});
export type CloudSessionTeleportResponse = typeof CloudSessionTeleportResponse.Type;
