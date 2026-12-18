import * as Schema from "effect/Schema";
import {
  ProjectId,
  TrimmedNonEmptyString,
  NonBlankString,
  IsoDateTime,
  NonNegativeInt,
} from "./baseSchemas.ts";

export const WorkspaceMember = Schema.Struct({
  path: NonBlankString,
  name: TrimmedNonEmptyString,
  remoteUrl: Schema.optional(Schema.NullOr(TrimmedNonEmptyString)),
  defaultBranch: Schema.optional(TrimmedNonEmptyString),
  isPrimary: Schema.Boolean,
});
export type WorkspaceMember = typeof WorkspaceMember.Type;

export const MultiRepoWorkspace = Schema.Struct({
  id: TrimmedNonEmptyString,
  projectId: ProjectId,
  rootPath: NonBlankString,
  codeWorkspaceFile: Schema.optional(Schema.NullOr(NonBlankString)),
  members: Schema.Array(WorkspaceMember).check(Schema.isMinLength(1)),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type MultiRepoWorkspace = typeof MultiRepoWorkspace.Type;

export const RepoFileChange = Schema.Struct({
  path: NonBlankString,
  status: Schema.Literals(["added", "modified", "deleted", "renamed", "copied"]),
  insertions: NonNegativeInt,
  deletions: NonNegativeInt,
});
export type RepoFileChange = typeof RepoFileChange.Type;

export const RepoChangeSet = Schema.Struct({
  repoName: TrimmedNonEmptyString,
  repoPath: NonBlankString,
  branch: TrimmedNonEmptyString,
  baseCommit: Schema.optional(TrimmedNonEmptyString),
  headCommit: Schema.optional(TrimmedNonEmptyString),
  files: Schema.Array(RepoFileChange),
  totalInsertions: NonNegativeInt,
  totalDeletions: NonNegativeInt,
});
export type RepoChangeSet = typeof RepoChangeSet.Type;

export const MultiRepoDiff = Schema.Struct({
  workspaceId: TrimmedNonEmptyString,
  repos: Schema.Array(RepoChangeSet),
  totalInsertions: NonNegativeInt,
  totalDeletions: NonNegativeInt,
  totalFiles: NonNegativeInt,
});
export type MultiRepoDiff = typeof MultiRepoDiff.Type;

export const RepoPRPlan = Schema.Struct({
  repoName: TrimmedNonEmptyString,
  repoPath: NonBlankString,
  branch: TrimmedNonEmptyString,
  baseBranch: TrimmedNonEmptyString,
  title: TrimmedNonEmptyString,
  body: Schema.String,
});
export type RepoPRPlan = typeof RepoPRPlan.Type;

export const MultiRepoPRPlan = Schema.Struct({
  workspaceId: TrimmedNonEmptyString,
  featureDescription: TrimmedNonEmptyString,
  repos: Schema.Array(RepoPRPlan).check(Schema.isMinLength(1)),
});
export type MultiRepoPRPlan = typeof MultiRepoPRPlan.Type;

export const RepoPRResult = Schema.Struct({
  repoName: TrimmedNonEmptyString,
  prUrl: Schema.optional(Schema.NullOr(TrimmedNonEmptyString)),
  prNumber: Schema.optional(Schema.NullOr(NonNegativeInt)),
  status: Schema.Literals(["created", "failed", "skipped"]),
  error: Schema.optional(Schema.NullOr(Schema.String)),
});
export type RepoPRResult = typeof RepoPRResult.Type;

export const MultiRepoPRResult = Schema.Struct({
  workspaceId: TrimmedNonEmptyString,
  repos: Schema.Array(RepoPRResult),
});
export type MultiRepoPRResult = typeof MultiRepoPRResult.Type;

export const RepoStatus = Schema.Struct({
  repoName: TrimmedNonEmptyString,
  repoPath: NonBlankString,
  branch: TrimmedNonEmptyString,
  isClean: Schema.Boolean,
  ahead: NonNegativeInt,
  behind: NonNegativeInt,
  hasConflicts: Schema.Boolean,
  untrackedCount: NonNegativeInt,
  modifiedCount: NonNegativeInt,
});
export type RepoStatus = typeof RepoStatus.Type;

export const MultiRepoStatus = Schema.Struct({
  workspaceId: TrimmedNonEmptyString,
  repos: Schema.Array(RepoStatus),
});
export type MultiRepoStatus = typeof MultiRepoStatus.Type;

export const DiscoverWorkspaceRequest = Schema.Struct({
  rootPath: NonBlankString,
  codeWorkspaceFile: Schema.optional(Schema.NullOr(NonBlankString)),
});
export type DiscoverWorkspaceRequest = typeof DiscoverWorkspaceRequest.Type;

export const CreateWorkspaceRequest = Schema.Struct({
  projectId: ProjectId,
  rootPath: NonBlankString,
  members: Schema.optional(Schema.Array(WorkspaceMember)),
  codeWorkspaceFile: Schema.optional(Schema.NullOr(NonBlankString)),
});
export type CreateWorkspaceRequest = typeof CreateWorkspaceRequest.Type;

export const CreateWorktreesRequest = Schema.Struct({
  workspaceId: TrimmedNonEmptyString,
  branchName: TrimmedNonEmptyString,
});
export type CreateWorktreesRequest = typeof CreateWorktreesRequest.Type;

export const WorktreeResult = Schema.Struct({
  repoName: TrimmedNonEmptyString,
  worktreePath: NonBlankString,
  branch: TrimmedNonEmptyString,
  status: Schema.Literals(["created", "failed", "exists"]),
  error: Schema.optional(Schema.NullOr(Schema.String)),
});
export type WorktreeResult = typeof WorktreeResult.Type;

export const CreateWorktreesResult = Schema.Struct({
  workspaceId: TrimmedNonEmptyString,
  repos: Schema.Array(WorktreeResult),
});
export type CreateWorktreesResult = typeof CreateWorktreesResult.Type;

export const BranchStrategy = Schema.Literals(["unified", "independent"]);
export type BranchStrategy = typeof BranchStrategy.Type;
