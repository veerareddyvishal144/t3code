import {
  BlameFileRequest,
  CallSnapshot,
  CheckpointId,
  CheckpointTimeline,
  CloudSession,
  CloudSessionId,
  CloudSessionProvider,
  FileProvenance,
  GetTimelineRequest,
  MultiRepoDiff,
  MultiRepoWorkspace,
  OrchestratorMcpFailure,
  ProjectId,
  ProviderApprovalDecision,
  RestoreCheckpointResponse,
  RuntimeRequestId,
  ThreadId,
  TrimmedNonEmptyString,
  VerifyBundle,
  VerifyPlan,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { Tool, Toolkit } from "effect/ai";

import * as AgentBlameService from "../../../agent-blame/AgentBlameService.ts";
import * as CallModeService from "../../../call-mode/CallModeService.ts";
import * as CloudSessionManager from "../../../cloud-sessions/CloudSessionManager.ts";
import * as MultiRepoService from "../../../multi-repo/MultiRepoService.ts";
import * as ProofOfWorkService from "../../../proof-of-work/ProofOfWorkService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";

const shared = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    ProofOfWorkService.ProofOfWorkService,
    AgentBlameService.AgentBlameService,
    CallModeService.CallModeService,
    CloudSessionManager.CloudSessionManager,
    MultiRepoService.MultiRepoService,
  ],
};

const idempotentReadonly = { readonly: true, idempotent: true } as const;

const VerifyInspectTool = Tool.make("t3_thread_verify_inspect", {
  ...shared,
  description:
    "Read a thread's Proof of Work plan and latest evidence bundle. The bundle is stale when the workspace changed after verification.",
  parameters: Schema.Struct({ threadId: ThreadId }),
  success: Schema.Struct({ plan: Schema.NullOr(VerifyPlan), bundle: Schema.NullOr(VerifyBundle) }),
})
  .annotate(Tool.Title, "Inspect thread verification")
  .annotate(Tool.Readonly, idempotentReadonly.readonly)
  .annotate(Tool.Idempotent, idempotentReadonly.idempotent)
  .annotate(Tool.Destructive, false);

const VerifyRunTool = Tool.make("t3_thread_verify", {
  ...shared,
  description:
    "Run the thread workspace's verify steps from t3.json on the server and record the evidence bundle (exit codes, capped logs, hashes).",
  parameters: Schema.Struct({ threadId: ThreadId }),
  success: VerifyBundle,
})
  .annotate(Tool.Title, "Verify thread work")
  .annotate(Tool.Destructive, false);

const BlameFileTool = Tool.make("t3_blame_file", {
  ...shared,
  description:
    "Attribute a file's surviving lines to the agent turns (thread, run, model, prompt) whose checkpoint last changed them. Lines from outside T3 are reported as local.",
  parameters: BlameFileRequest,
  success: FileProvenance,
})
  .annotate(Tool.Title, "Blame file by agent turn")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.Destructive, false);

const TimelineTool = Tool.make("t3_checkpoint_timeline", {
  ...shared,
  description:
    "List a thread's checkpoint timeline (Time Machine): every turn snapshot with model, time, changed files, and tree hash.",
  parameters: GetTimelineRequest,
  success: CheckpointTimeline,
})
  .annotate(Tool.Title, "Checkpoint timeline")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.Destructive, false);

const RestoreTool = Tool.make("t3_checkpoint_restore", {
  ...shared,
  description:
    "Restore a checkpoint into a new git worktree on a new branch. The thread's own worktree is untouched.",
  parameters: Schema.Struct({
    threadId: ThreadId,
    checkpointId: CheckpointId,
    branchName: Schema.optional(TrimmedNonEmptyString),
  }),
  success: RestoreCheckpointResponse,
})
  .annotate(Tool.Title, "Restore checkpoint to new worktree")
  .annotate(Tool.Destructive, false);

const CallSnapshotTool = Tool.make("t3_call_snapshot", {
  ...shared,
  description:
    "Read a thread's recent conversation and pending requests for voice supervision (Call T3).",
  parameters: Schema.Struct({ threadId: ThreadId }),
  success: CallSnapshot,
})
  .annotate(Tool.Title, "Read call conversation")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.Destructive, false);

const CallSendTool = Tool.make("t3_call_send", {
  ...shared,
  description:
    "Send a follow-up message to a thread on the user's behalf (for example a spoken instruction). Refused while a request is pending; answer it with t3_call_respond instead.",
  parameters: Schema.Struct({ threadId: ThreadId, text: TrimmedNonEmptyString }),
  success: Schema.Struct({ sent: Schema.Literal(true) }),
})
  .annotate(Tool.Title, "Send message to thread")
  .annotate(Tool.Destructive, false);

const CallRespondTool = Tool.make("t3_call_respond", {
  ...shared,
  description:
    "Answer a thread's pending approval or question request (for example a spoken yes/no during a Call T3 session).",
  parameters: Schema.Struct({
    threadId: ThreadId,
    requestId: RuntimeRequestId,
    decision: ProviderApprovalDecision,
    feedback: Schema.optional(Schema.String),
  }),
  success: Schema.Struct({ answered: Schema.Literal(true) }),
})
  .annotate(Tool.Title, "Answer pending request")
  .annotate(Tool.Destructive, false);

const CloudListTool = Tool.make("t3_cloud_sessions_list", {
  ...shared,
  description: "List tracked cloud sessions (Claude today) with status and task.",
  success: Schema.Struct({ sessions: Schema.Array(CloudSession) }),
})
  .annotate(Tool.Title, "List cloud sessions")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.Destructive, false);

const CloudStartTool = Tool.make("t3_cloud_session_start", {
  ...shared,
  description:
    "Start a Claude cloud session for a project task. Returns the tracked session; status is reported as unknown until the provider reports otherwise.",
  parameters: Schema.Struct({
    projectId: ProjectId,
    provider: CloudSessionProvider,
    task: TrimmedNonEmptyString,
    model: Schema.optional(TrimmedNonEmptyString),
  }),
  success: CloudSession,
})
  .annotate(Tool.Title, "Start cloud session")
  .annotate(Tool.Destructive, false);

const CloudSteerTool = Tool.make("t3_cloud_session_steer", {
  ...shared,
  description: "Send a follow-up message to a tracked cloud session.",
  parameters: Schema.Struct({ id: CloudSessionId, message: TrimmedNonEmptyString }),
  success: Schema.Struct({ sent: Schema.Literal(true) }),
})
  .annotate(Tool.Title, "Steer cloud session")
  .annotate(Tool.Destructive, false);

const MultiRepoDiscoverTool = Tool.make("t3_multi_repo_discover", {
  ...shared,
  description:
    "Discover the git repositories in a project workspace (primary plus tracked folders) for multi-repo work.",
  parameters: Schema.Struct({ projectId: ProjectId }),
  success: MultiRepoWorkspace,
})
  .annotate(Tool.Title, "Discover workspace repositories")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.Destructive, false);

const MultiRepoDiffTool = Tool.make("t3_multi_repo_diff", {
  ...shared,
  description:
    "Read changes grouped by repository for a multi-repo project, optionally scoped to one thread's worktree.",
  parameters: Schema.Struct({
    projectId: ProjectId,
    threadId: Schema.optional(ThreadId),
  }),
  success: MultiRepoDiff,
})
  .annotate(Tool.Title, "Read multi-repo diff")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.Destructive, false);

export const WorkbenchToolkit = Toolkit.make(
  VerifyInspectTool,
  VerifyRunTool,
  BlameFileTool,
  TimelineTool,
  RestoreTool,
  CallSnapshotTool,
  CallSendTool,
  CallRespondTool,
  CloudListTool,
  CloudStartTool,
  CloudSteerTool,
  MultiRepoDiscoverTool,
  MultiRepoDiffTool,
);
