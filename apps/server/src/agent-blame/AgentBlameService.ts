import {
  type BlameEntry,
  type BlameFileRequest,
  type CheckpointTimeline,
  type FileProvenance,
  type GetTimelineRequest,
  type RestoreCheckpointRequest,
  type RestoreCheckpointResponse,
  type TimelineEntry,
  type ThreadId,
} from "@t3tools/contracts";
import { diffLines } from "diff";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProcessRunner from "../processRunner.ts";
import * as ServerConfig from "../config.ts";

export class AgentBlameError extends Schema.TaggedError<AgentBlameError>()("AgentBlameError", {
  operation: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message() {
    return `Could not ${this.operation}. The checkpoint or file may no longer be available.`;
  }
}

export class AgentBlameService extends Context.Service<
  AgentBlameService,
  {
    readonly blameFile: (
      request: BlameFileRequest,
    ) => Effect.Effect<FileProvenance, AgentBlameError>;
    readonly getTimeline: (
      request: GetTimelineRequest,
    ) => Effect.Effect<CheckpointTimeline, AgentBlameError>;
    readonly restoreCheckpoint: (
      request: RestoreCheckpointRequest,
    ) => Effect.Effect<RestoreCheckpointResponse, AgentBlameError>;
  }
>()("t3/agent-blame/AgentBlameService") {}

function attributeLines<A>(
  before: string,
  after: string,
  previous: readonly (A | null)[],
  author: A | null,
): (A | null)[] {
  const next: (A | null)[] = [];
  let offset = 0;
  for (const part of diffLines(before, after)) {
    const count = part.count ?? 0;
    if (part.added) next.push(...Array<A | null>(count).fill(author));
    else {
      if (!part.removed) next.push(...previous.slice(offset, offset + count));
      offset += count;
    }
  }
  return next;
}

const make = Effect.gen(function* () {
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const runner = yield* ProcessRunner.ProcessRunner;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* ServerConfig.ServerConfig;
  const random = yield* SecureRandom.SecureRandom;
  const git = Effect.fn("AgentBlame.git")(function* (cwd: string, args: readonly string[]) {
    const result = yield* runner.run({
      command: "git",
      args,
      cwd,
      maxOutputBytes: 8 * 1024 * 1024,
    });
    if (result.code !== 0) return yield* new AgentBlameError({ operation: "read checkpoint" });
    return result.stdout;
  });
  const records = (threadId: ThreadId) =>
    projections.getThreadRecords(threadId, ["checkpoints", "checkpointScopes", "runs"]);
  const getTimeline = Effect.fn("AgentBlame.getTimeline")(
    function* (request: GetTimelineRequest) {
      const thread = yield* projections.getThread(request.threadId);
      const data = yield* records(request.threadId);
      const entries: TimelineEntry[] = [];
      for (const cp of data.checkpoints) {
        const scope = data.checkpointScopes.find((s) => s.id === cp.scopeId);
        if (!scope || cp.conversationOnly) continue;
        const run = data.runs.find((r) => r.id === cp.runId);
        const capturedAt = DateTime.formatIso(cp.capturedAt);
        if (
          (request.model && run?.modelSelection.model !== request.model) ||
          (request.afterDate && capturedAt < request.afterDate) ||
          (request.beforeDate && capturedAt > request.beforeDate)
        )
          continue;
        entries.push({
          checkpointId: cp.id,
          checkpointRef: cp.ref,
          scopeId: cp.scopeId,
          threadId: thread.id,
          threadTitle: thread.title || "Untitled",
          runId: cp.runId,
          runOrdinal: run?.ordinal ?? null,
          model: run?.modelSelection.model ?? "Baseline",
          provider: run?.providerInstanceId ?? "local",
          capturedAt,
          changedFiles: cp.files.map((f) => f.path),
          changedFileCount: cp.filesTotal?.count ?? cp.files.length,
          treeHash: cp.ref,
          status: cp.status,
        });
      }
      entries.sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
      return {
        repoPath: data.checkpointScopes[0]?.cwd ?? request.repoPath,
        entries: entries.slice(request.offset ?? 0, (request.offset ?? 0) + (request.limit ?? 500)),
        totalCount: entries.length,
      };
    },
    Effect.mapError((cause) => new AgentBlameError({ operation: "read timeline", cause })),
  );
  const blameFile = Effect.fn("AgentBlame.blameFile")(
    function* (request: BlameFileRequest) {
      const thread = yield* projections.getThread(request.threadId);
      const data = yield* records(request.threadId);
      const scope = request.scopeId
        ? data.checkpointScopes.find((s) => s.id === request.scopeId)
        : data.checkpointScopes.find((s) => s.parentScopeId === null);
      if (!scope) return yield* new AgentBlameError({ operation: "find checkpoint scope" });
      const relative = path.relative(scope.cwd, path.resolve(scope.cwd, request.filePath));
      if (
        !relative ||
        relative === ".." ||
        relative.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relative)
      )
        return yield* new AgentBlameError({ operation: "read file outside workspace" });
      const checkpoints = data.checkpoints
        .filter((cp) => cp.scopeId === scope.id && cp.status === "ready" && !cp.conversationOnly)
        .sort((a, b) => a.ordinalWithinScope - b.ordinalWithinScope);
      let before = "";
      let authors: (BlameEntry | null)[] = [];
      for (const cp of checkpoints) {
        const exists = yield* runner.run({
          command: "git",
          args: ["cat-file", "-e", `${cp.ref}:${relative.split(path.sep).join("/")}`],
          cwd: scope.cwd,
        });
        const after =
          exists.code === 0
            ? yield* git(scope.cwd, ["show", `${cp.ref}:${relative.split(path.sep).join("/")}`])
            : "";
        const run = data.runs.find((r) => r.id === cp.runId);
        const author: BlameEntry | null = run
          ? {
              startLine: 1,
              endLine: 1,
              threadId: thread.id,
              threadTitle: thread.title || "Untitled",
              runId: run.id,
              runOrdinal: run.ordinal,
              model: run.modelSelection.model,
              provider: run.providerInstanceId,
              promptSnippet: null,
              checkpointId: cp.id,
              checkpointRef: cp.ref,
              capturedAt: DateTime.formatIso(cp.capturedAt),
            }
          : null;
        authors = attributeLines(before, after, authors, author);
        before = after;
      }
      const result: FileProvenance = {
        filePath: request.filePath,
        totalLines: authors.length,
        entries: [],
        unknownEntries: [],
        asOfCheckpointId: checkpoints.at(-1)?.id ?? null,
      };
      const entries: BlameEntry[] = [];
      const unknownEntries: FileProvenance["unknownEntries"][number][] = [];
      for (let i = 0; i < authors.length;) {
        const author = authors[i];
        let end = i + 1;
        while (end < authors.length && authors[end] === author) end++;
        if (author) entries.push({ ...author, startLine: i + 1, endLine: end });
        else unknownEntries.push({ startLine: i + 1, endLine: end, source: "local" });
        i = end;
      }
      return { ...result, entries, unknownEntries };
    },
    Effect.mapError((cause) => new AgentBlameError({ operation: "attribute file", cause })),
  );
  const restoreCheckpoint = Effect.fn("AgentBlame.restoreCheckpoint")(
    function* (request: RestoreCheckpointRequest) {
      const data = yield* records(request.threadId);
      const cp = data.checkpoints.find(
        (c) => c.id === request.checkpointId && c.status === "ready" && !c.conversationOnly,
      );
      const scope = cp && data.checkpointScopes.find((s) => s.id === cp.scopeId);
      if (!cp || !scope) return yield* new AgentBlameError({ operation: "find checkpoint" });
      const id = yield* random.uuidV4();
      const branchName = request.branchName ?? `restore/${id}`;
      yield* git(scope.cwd, ["check-ref-format", "--branch", branchName]);
      const commitHash = (yield* git(scope.cwd, [
        "rev-parse",
        "--verify",
        "--end-of-options",
        `${cp.ref}^{commit}`,
      ])).trim();
      const worktreePath = path.join(config.worktreesDir, `restore-${id}`);
      yield* fs.makeDirectory(config.worktreesDir, { recursive: true });
      yield* git(scope.cwd, ["worktree", "add", "-b", branchName, "--", worktreePath, commitHash]);
      return { branchName, worktreePath, commitHash };
    },
    Effect.mapError(
      (cause) => new AgentBlameError({ operation: "restore checkpoint to a new worktree", cause }),
    ),
  );
  return AgentBlameService.of({ blameFile, getTimeline, restoreCheckpoint });
});
export const layer = Layer.effect(AgentBlameService, make);
