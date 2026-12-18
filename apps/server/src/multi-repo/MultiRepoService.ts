import {
  CommandId,
  ProjectId,
  type WorkspaceMember,
  type MultiRepoWorkspace,
  type MultiRepoDiff,
  type RepoChangeSet,
  type RepoFileChange,
  type CreateWorktreesResult,
  type ThreadId,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as ProjectService from "../project/ProjectService.ts";
import * as WorkspaceFolders from "../workspace/WorkspaceFolders.ts";
import * as TaskFolders from "../workspace/TaskFolders.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProcessRunner from "../processRunner.ts";

export class MultiRepoError extends Schema.TaggedError<MultiRepoError>()("MultiRepoError", {
  operation: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message() {
    return `Could not ${this.operation}. Check the selected project and repositories.`;
  }
}
export class MultiRepoService extends Context.Service<
  MultiRepoService,
  {
    readonly discoverWorkspace: (
      projectId: ProjectId,
    ) => Effect.Effect<MultiRepoWorkspace, MultiRepoError>;
    readonly createWorkspace: (
      projectId: ProjectId,
      members: readonly WorkspaceMember[],
    ) => Effect.Effect<MultiRepoWorkspace, MultiRepoError>;
    readonly getDiff: (
      projectId: ProjectId,
      threadId?: ThreadId,
    ) => Effect.Effect<MultiRepoDiff, MultiRepoError>;
    readonly createWorktrees: (
      projectId: ProjectId,
      branchName: string,
    ) => Effect.Effect<CreateWorktreesResult, MultiRepoError>;
  }
>()("t3/multi-repo/MultiRepoService") {}

const make = Effect.gen(function* () {
  const projects = yield* ProjectService.ProjectService;
  const folders = yield* WorkspaceFolders.WorkspaceFolders;
  const tasks = yield* TaskFolders.TaskFolders;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const runner = yield* ProcessRunner.ProcessRunner;
  const random = yield* SecureRandom.SecureRandom;
  const projectFor = Effect.fn("MultiRepo.project")(function* (projectId: ProjectId) {
    const project = yield* projects.getById(projectId);
    if (Option.isNone(project)) return yield* new MultiRepoError({ operation: "find project" });
    return project.value;
  });
  const git = Effect.fn("MultiRepo.git")(function* (cwd: string, args: readonly string[]) {
    const result = yield* runner.run({ command: "git", args, cwd });
    if (result.code !== 0)
      return yield* new MultiRepoError({ operation: "read repository changes" });
    return result.stdout;
  });
  const discoverWorkspace = Effect.fn("MultiRepo.discoverWorkspace")(
    function* (projectId: ProjectId) {
      const project = yield* projectFor(projectId);
      const discovered = yield* folders.scan({ workspaceRoot: project.workspaceRoot });
      const tracked = yield* folders.list({ projectId });
      const members = new Map<string, WorkspaceMember>();
      if (discovered.isGitRepository)
        members.set(project.workspaceRoot, {
          path: project.workspaceRoot,
          name: project.title,
          isPrimary: true,
        });
      for (const folder of [
        ...discovered.folders.filter((f) => f.isGitRepository),
        ...tracked.folders.filter((f) => f.state === "git"),
      ]) {
        if (!members.has(folder.path))
          members.set(folder.path, {
            path: folder.path,
            name: folder.name,
            isPrimary: members.size === 0,
          });
      }
      if (!members.size) return yield* new MultiRepoError({ operation: "find Git repositories" });
      return {
        id: projectId,
        projectId,
        rootPath: project.workspaceRoot,
        codeWorkspaceFile: discovered.codeWorkspaceFile,
        members: [...members.values()],
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
      };
    },
    Effect.mapError((cause) => new MultiRepoError({ operation: "discover repositories", cause })),
  );
  const createWorkspace = Effect.fn("MultiRepo.createWorkspace")(
    function* (projectId: ProjectId, members: readonly WorkspaceMember[]) {
      const project = yield* projectFor(projectId);
      yield* projects.update({
        projectId,
        commandId: CommandId.make(yield* random.uuidV4()),
        trackFolders: members
          .filter((m) => m.path !== project.workspaceRoot)
          .map((m) => ({ path: m.path, name: m.name })),
      });
      return yield* discoverWorkspace(projectId);
    },
    Effect.mapError((cause) => new MultiRepoError({ operation: "save repositories", cause })),
  );
  const getDiff = Effect.fn("MultiRepo.getDiff")(
    function* (projectId: ProjectId, threadId?: ThreadId) {
      const workspace = yield* discoverWorkspace(projectId);
      let members = workspace.members;
      if (threadId) {
        const thread = yield* projections.getThread(threadId);
        if (thread.projectId !== projectId)
          return yield* new MultiRepoError({ operation: "match thread to project" });
        const extra = yield* folders.forThread({ projectId, worktreePath: thread.worktreePath });
        if (thread.worktreePath) {
          const root = workspace.members.find((m) => m.path === workspace.rootPath);
          members = [
            ...(root ? [{ ...root, path: thread.worktreePath }] : []),
            ...extra.folders
              .filter((f) => f.isGitRepository)
              .map((f) => ({ path: f.path, name: f.name, isPrimary: false })),
          ];
        }
      }
      const repos: RepoChangeSet[] = [];
      for (const member of members) {
        const branch = (yield* git(member.path, ["rev-parse", "--abbrev-ref", "HEAD"])).trim();
        const headCommit = (yield* git(member.path, ["rev-parse", "HEAD"])).trim();
        const stats = (yield* git(member.path, [
          "diff",
          "--numstat",
          "--no-renames",
          "-z",
          "HEAD",
          "--",
        ]))
          .split("\0")
          .filter(Boolean);
        const files: RepoFileChange[] = stats.map((row) => {
          const first = row.indexOf("\t");
          const second = row.indexOf("\t", first + 1);
          return {
            path: row.slice(second + 1),
            status: "modified",
            insertions: Number(row.slice(0, first)) || 0,
            deletions: Number(row.slice(first + 1, second)) || 0,
          };
        });
        const untracked = (yield* git(member.path, [
          "ls-files",
          "--others",
          "--exclude-standard",
          "-z",
        ]))
          .split("\0")
          .filter(Boolean);
        for (const file of untracked)
          files.push({ path: file, status: "added", insertions: 0, deletions: 0 });
        repos.push({
          repoName: member.name,
          repoPath: member.path,
          branch,
          headCommit,
          files,
          totalInsertions: files.reduce((sum, f) => sum + f.insertions, 0),
          totalDeletions: files.reduce((sum, f) => sum + f.deletions, 0),
        });
      }
      return {
        workspaceId: projectId,
        repos,
        totalInsertions: repos.reduce((s, r) => s + r.totalInsertions, 0),
        totalDeletions: repos.reduce((s, r) => s + r.totalDeletions, 0),
        totalFiles: repos.reduce((s, r) => s + r.files.length, 0),
      };
    },
    Effect.mapError((cause) => new MultiRepoError({ operation: "read grouped changes", cause })),
  );
  const createWorktrees = Effect.fn("MultiRepo.createWorktrees")(
    function* (projectId: ProjectId, branchName: string) {
      const plan = yield* tasks.plan({ projectId });
      if (!plan)
        return yield* new MultiRepoError({
          operation: "plan worktrees; save at least one additional repository first",
        });
      const result = yield* tasks.create({
        plan,
        branch: branchName,
        projectStart: { refName: "HEAD", baseRefName: "HEAD" },
        startFromOrigin: false,
        projectCommands: "request-not-permitted",
      });
      return {
        workspaceId: projectId,
        repos: [
          ...(result.taskFolder.projectIsWorktree
            ? [
                {
                  repoName: "Project",
                  worktreePath: result.taskFolder.projectPath,
                  branch: result.branch,
                  status: "created" as const,
                },
              ]
            : []),
          ...result.taskFolder.repositories.map((r) => ({
            repoName: r.name,
            worktreePath: r.worktreePath,
            branch: result.branch,
            status: "created" as const,
          })),
        ],
      };
    },
    Effect.mapError(
      (cause) => new MultiRepoError({ operation: "create coordinated worktrees", cause }),
    ),
  );
  return MultiRepoService.of({ discoverWorkspace, createWorkspace, getDiff, createWorktrees });
});
export const layer = Layer.effect(MultiRepoService, make);
