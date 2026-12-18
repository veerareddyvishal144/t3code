import { IsoDateTime } from "./baseSchemas.ts";
import * as Schema from "effect/Schema";

import {
  CheckpointId,
  CheckpointRef,
  CheckpointScopeId,
  NonNegativeInt,
  PositiveInt,
  RunId,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";

export const BlameEntry = Schema.Struct({
  startLine: PositiveInt,
  endLine: PositiveInt,
  threadId: ThreadId,
  threadTitle: TrimmedNonEmptyString,
  runId: RunId,
  runOrdinal: PositiveInt,
  model: TrimmedNonEmptyString,
  provider: TrimmedNonEmptyString,
  promptSnippet: Schema.NullOr(Schema.String),
  checkpointId: CheckpointId,
  checkpointRef: CheckpointRef,
  capturedAt: IsoDateTime,
});
export type BlameEntry = typeof BlameEntry.Type;

export const UnknownBlameEntry = Schema.Struct({
  startLine: PositiveInt,
  endLine: PositiveInt,
  source: Schema.Literal("local"),
});
export type UnknownBlameEntry = typeof UnknownBlameEntry.Type;

export const FileProvenance = Schema.Struct({
  filePath: TrimmedNonEmptyString,
  totalLines: NonNegativeInt,
  entries: Schema.Array(BlameEntry),
  unknownEntries: Schema.Array(UnknownBlameEntry),
  asOfCheckpointId: Schema.NullOr(CheckpointId),
});
export type FileProvenance = typeof FileProvenance.Type;

export const BlameFileRequest = Schema.Struct({
  filePath: TrimmedNonEmptyString,
  scopeId: Schema.optional(CheckpointScopeId),
  threadId: ThreadId,
});
export type BlameFileRequest = typeof BlameFileRequest.Type;

export const BlameFileResponse = FileProvenance;
export type BlameFileResponse = typeof BlameFileResponse.Type;

export const TimelineEntry = Schema.Struct({
  checkpointId: CheckpointId,
  checkpointRef: CheckpointRef,
  scopeId: CheckpointScopeId,
  threadId: ThreadId,
  threadTitle: TrimmedNonEmptyString,
  runId: Schema.NullOr(RunId),
  runOrdinal: Schema.NullOr(PositiveInt),
  model: TrimmedNonEmptyString,
  provider: TrimmedNonEmptyString,
  capturedAt: IsoDateTime,
  changedFiles: Schema.Array(TrimmedNonEmptyString),
  changedFileCount: NonNegativeInt,
  treeHash: TrimmedNonEmptyString,
  status: Schema.Literals(["ready", "missing", "error", "stale"]),
});
export type TimelineEntry = typeof TimelineEntry.Type;

export const CheckpointTimeline = Schema.Struct({
  repoPath: TrimmedNonEmptyString,
  entries: Schema.Array(TimelineEntry),
  totalCount: NonNegativeInt,
});
export type CheckpointTimeline = typeof CheckpointTimeline.Type;

export const GetTimelineRequest = Schema.Struct({
  repoPath: TrimmedNonEmptyString,
  threadId: ThreadId,
  model: Schema.optional(TrimmedNonEmptyString),
  afterDate: Schema.optional(IsoDateTime),
  beforeDate: Schema.optional(IsoDateTime),
  limit: Schema.optional(PositiveInt),
  offset: Schema.optional(NonNegativeInt),
});
export type GetTimelineRequest = typeof GetTimelineRequest.Type;

export const GetTimelineResponse = CheckpointTimeline;
export type GetTimelineResponse = typeof GetTimelineResponse.Type;

export const RestoreCheckpointRequest = Schema.Struct({
  threadId: ThreadId,
  checkpointId: CheckpointId,
  branchName: Schema.optional(TrimmedNonEmptyString),
});
export type RestoreCheckpointRequest = typeof RestoreCheckpointRequest.Type;

export const RestoreCheckpointResponse = Schema.Struct({
  branchName: TrimmedNonEmptyString,
  worktreePath: TrimmedNonEmptyString,
  commitHash: TrimmedNonEmptyString,
});
export type RestoreCheckpointResponse = typeof RestoreCheckpointResponse.Type;
