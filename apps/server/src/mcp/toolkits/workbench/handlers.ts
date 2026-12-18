import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as AgentBlameService from "../../../agent-blame/AgentBlameService.ts";
import * as CallModeService from "../../../call-mode/CallModeService.ts";
import * as CloudSessionManager from "../../../cloud-sessions/CloudSessionManager.ts";
import * as MultiRepoService from "../../../multi-repo/MultiRepoService.ts";
import * as ProofOfWorkService from "../../../proof-of-work/ProofOfWorkService.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { WorkbenchToolkit } from "./tools.ts";

const toFailure = (error: { readonly message: string }) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message: error.message });

const linkedCallers = { refused: "operate this environment's workbench tools" } as const;

export const layer = McpToolAccess.toLayer(WorkbenchToolkit, {
  t3_thread_verify_inspect: McpToolAccess.reads(({ threadId }) =>
    ProofOfWorkService.ProofOfWorkService.pipe(
      Effect.flatMap((proof) => proof.inspect(threadId)),
      Effect.mapError(toFailure),
    ),
  ),
  t3_thread_verify: McpToolAccess.writes(
    ({ threadId }) =>
      ProofOfWorkService.ProofOfWorkService.pipe(
        Effect.flatMap((proof) => proof.verify(threadId)),
        Effect.mapError(toFailure),
      ),
    { linkedCallers },
  ),
  t3_blame_file: McpToolAccess.reads((request) =>
    AgentBlameService.AgentBlameService.pipe(
      Effect.flatMap((blame) => blame.blameFile(request)),
      Effect.mapError(toFailure),
    ),
  ),
  t3_checkpoint_timeline: McpToolAccess.reads((request) =>
    AgentBlameService.AgentBlameService.pipe(
      Effect.flatMap((blame) => blame.getTimeline(request)),
      Effect.mapError(toFailure),
    ),
  ),
  t3_checkpoint_restore: McpToolAccess.writes(
    (request) =>
      AgentBlameService.AgentBlameService.pipe(
        Effect.flatMap((blame) => blame.restoreCheckpoint(request)),
        Effect.mapError(toFailure),
      ),
    { linkedCallers },
  ),
  t3_call_snapshot: McpToolAccess.reads(({ threadId }) =>
    CallModeService.CallModeService.pipe(
      Effect.flatMap((call) => call.snapshot(threadId)),
      Effect.mapError(toFailure),
    ),
  ),
  t3_call_send: McpToolAccess.writes(
    ({ threadId, text }) =>
      CallModeService.CallModeService.pipe(
        Effect.flatMap((call) => call.send(threadId, text)),
        Effect.map(() => ({ sent: true as const })),
        Effect.mapError(toFailure),
      ),
    { linkedCallers },
  ),
  t3_call_respond: McpToolAccess.writes(
    (input) =>
      CallModeService.CallModeService.pipe(
        Effect.flatMap((call) => call.respond(input)),
        Effect.map(() => ({ answered: true as const })),
        Effect.mapError(toFailure),
      ),
    { linkedCallers },
  ),
  t3_cloud_sessions_list: McpToolAccess.reads(() =>
    CloudSessionManager.CloudSessionManager.pipe(
      Effect.flatMap((cloud) => cloud.list()),
      Effect.map((sessions) => ({ sessions })),
      Effect.mapError(toFailure),
    ),
  ),
  t3_cloud_session_start: McpToolAccess.writes(
    (input) =>
      CloudSessionManager.CloudSessionManager.pipe(
        Effect.flatMap((cloud) => cloud.start(input)),
        Effect.mapError(toFailure),
      ),
    { linkedCallers },
  ),
  t3_cloud_session_steer: McpToolAccess.writes(
    ({ id, message }) =>
      CloudSessionManager.CloudSessionManager.pipe(
        Effect.flatMap((cloud) => cloud.steer(id, message)),
        Effect.map(() => ({ sent: true as const })),
        Effect.mapError(toFailure),
      ),
    { linkedCallers },
  ),
  t3_multi_repo_discover: McpToolAccess.reads(({ projectId }) =>
    MultiRepoService.MultiRepoService.pipe(
      Effect.flatMap((multiRepo) => multiRepo.discoverWorkspace(projectId)),
      Effect.mapError(toFailure),
    ),
  ),
  t3_multi_repo_diff: McpToolAccess.reads(({ projectId, threadId }) =>
    MultiRepoService.MultiRepoService.pipe(
      Effect.flatMap((multiRepo) => multiRepo.getDiff(projectId, threadId)),
      Effect.mapError(toFailure),
    ),
  ),
});
