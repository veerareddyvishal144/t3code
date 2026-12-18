import { IsoDateTime } from "./baseSchemas.ts";
import * as Schema from "effect/Schema";

import { CheckpointId, EventId, RunId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const VerifyStepViewport = Schema.Struct({
  width: Schema.Number.check(Schema.isGreaterThan(0)),
  height: Schema.Number.check(Schema.isGreaterThan(0)),
});
export type VerifyStepViewport = typeof VerifyStepViewport.Type;

export const VerifyStep = Schema.Struct({
  name: TrimmedNonEmptyString,
  command: TrimmedNonEmptyString,
  required: Schema.optional(Schema.Boolean),
  timeoutMs: Schema.optional(Schema.Number.check(Schema.isGreaterThan(0))),
  previewUrl: Schema.optional(TrimmedNonEmptyString),
  previewViewport: Schema.optional(VerifyStepViewport),
});
export type VerifyStep = typeof VerifyStep.Type;

export const VerifyPlan = Schema.Struct({
  steps: Schema.Array(VerifyStep).check(Schema.isNonEmpty()),
  maxFixAttempts: Schema.optional(Schema.Number.check(Schema.isGreaterThanOrEqualTo(0))),
});
export type VerifyPlan = typeof VerifyPlan.Type;

export const VerifyScreenshot = Schema.Struct({
  attachmentId: TrimmedNonEmptyString,
  route: Schema.optional(TrimmedNonEmptyString),
  viewport: Schema.optional(VerifyStepViewport),
});
export type VerifyScreenshot = typeof VerifyScreenshot.Type;

export const VerifyStepEvidence = Schema.Struct({
  stepName: TrimmedNonEmptyString,
  command: TrimmedNonEmptyString,
  exitCode: Schema.Number,
  log: TrimmedNonEmptyString,
  logTruncated: Schema.Boolean,
  durationMs: Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)),
  screenshots: Schema.Array(VerifyScreenshot),
});
export type VerifyStepEvidence = typeof VerifyStepEvidence.Type;

export const VerifyResultStatus = Schema.Literals(["verified", "failed", "stale", "running"]);
export type VerifyResultStatus = typeof VerifyResultStatus.Type;

export const VerifyBundleId = Schema.String.pipe(Schema.brand("VerifyBundleId"));
export type VerifyBundleId = typeof VerifyBundleId.Type;

export const VerifyBundle = Schema.Struct({
  id: VerifyBundleId,
  threadId: ThreadId,
  runId: RunId,
  status: VerifyResultStatus,
  commitHash: TrimmedNonEmptyString,
  diffHash: TrimmedNonEmptyString,
  treeHash: TrimmedNonEmptyString,
  checkpointId: Schema.optional(CheckpointId),
  steps: Schema.Array(VerifyStepEvidence),
  totalDurationMs: Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)),
  fixAttempt: Schema.optional(Schema.Number.check(Schema.isGreaterThanOrEqualTo(0))),
  startedAt: IsoDateTime,
  completedAt: Schema.optional(IsoDateTime),
});
export type VerifyBundle = typeof VerifyBundle.Type;

const VerifyEventBase = Schema.Struct({
  id: EventId,
  threadId: ThreadId,
  runId: RunId,
  occurredAt: IsoDateTime,
});

export const VerifyStartedEvent = Schema.Struct({
  ...VerifyEventBase.fields,
  type: Schema.Literal("verify.started"),
  payload: Schema.Struct({
    bundleId: VerifyBundleId,
    plan: VerifyPlan,
    commitHash: TrimmedNonEmptyString,
    fixAttempt: Schema.optional(Schema.Number.check(Schema.isGreaterThanOrEqualTo(0))),
  }),
});
export type VerifyStartedEvent = typeof VerifyStartedEvent.Type;

export const VerifyStepCompletedEvent = Schema.Struct({
  ...VerifyEventBase.fields,
  type: Schema.Literal("verify.step-completed"),
  payload: Schema.Struct({
    bundleId: VerifyBundleId,
    evidence: VerifyStepEvidence,
    stepIndex: Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)),
    totalSteps: Schema.Number.check(Schema.isGreaterThan(0)),
  }),
});
export type VerifyStepCompletedEvent = typeof VerifyStepCompletedEvent.Type;

export const VerifyCompletedEvent = Schema.Struct({
  ...VerifyEventBase.fields,
  type: Schema.Literal("verify.completed"),
  payload: Schema.Struct({
    bundleId: VerifyBundleId,
    status: VerifyResultStatus,
    totalDurationMs: Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)),
    failedSteps: Schema.Array(TrimmedNonEmptyString),
  }),
});
export type VerifyCompletedEvent = typeof VerifyCompletedEvent.Type;

export const VerifyDomainEvent = Schema.Union([
  VerifyStartedEvent,
  VerifyStepCompletedEvent,
  VerifyCompletedEvent,
]);
export type VerifyDomainEvent = typeof VerifyDomainEvent.Type;
