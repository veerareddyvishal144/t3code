import { useState } from "react";
import type {
  MultiRepoDiff,
  MultiRepoPRPlan,
  RepoChangeSet,
  RepoFileChange,
} from "@t3tools/contracts";
import { T, useGT, plural, part } from "gt-react";

import { Badge } from "~/components/ui/badge";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

const statusStyles: Record<RepoFileChange["status"], { icon: string; color: string }> = {
  added: { icon: "+", color: "text-success" },
  modified: { icon: "~", color: "text-warning-foreground" },
  deleted: { icon: "-", color: "text-destructive" },
  renamed: { icon: "→", color: "text-info-foreground" },
  copied: { icon: "⊕", color: "text-info-foreground" },
};

function FileChangeRow({
  file,
  onSelect,
}: {
  readonly file: RepoFileChange;
  readonly onSelect?: (path: string) => void;
}) {
  const style = statusStyles[file.status];
  return (
    <button
      type="button"
      className="group flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-accent/50"
      onClick={() => onSelect?.(file.path)}
    >
      <span className={cn("w-4 text-center font-mono text-xs font-bold", style.color)}>
        {style.icon}
      </span>
      <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground/80">
        {file.path}
      </span>
      <span className="shrink-0 text-xs tabular-nums text-success">+{file.insertions}</span>
      <span className="shrink-0 text-xs tabular-nums text-destructive">-{file.deletions}</span>
    </button>
  );
}

function RepoSection({
  repo,
  onSelectFile,
}: {
  readonly repo: RepoChangeSet;
  readonly onSelectFile?: (repoName: string, path: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="rounded-lg border border-border/50 bg-card">
      <button
        type="button"
        className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-accent/30"
        onClick={() => setExpanded((p) => !p)}
      >
        <svg
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform",
            expanded && "rotate-90",
          )}
          viewBox="0 0 16 16"
          fill="currentColor"
        >
          <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" fill="none" />
        </svg>

        <svg
          className="size-4 shrink-0 text-muted-foreground"
          viewBox="0 0 16 16"
          fill="currentColor"
        >
          <path d="M2 2h5l2 2h5v9H2V2zm1 1v9h10V5H8.5L6.5 3H3z" />
        </svg>

        <span className="min-w-0 flex-1 truncate font-medium text-sm">{repo.repoName}</span>

        <Badge variant="outline" size="sm">
          {repo.branch}
        </Badge>

        <span className="shrink-0 text-xs text-muted-foreground">
          <span className="text-success">+{repo.totalInsertions}</span>{" "}
          <span className="text-destructive">-{repo.totalDeletions}</span>
          <T> across </T>
          {repo.files.length} {repo.files.length === 1 ? <T>file</T> : <T>files</T>}
        </span>

        <StatusDot repo={repo} />
      </button>

      {expanded && repo.files.length > 0 && (
        <div className="border-t border-border/30 px-1 py-1">
          {repo.files.map((file) => (
            <FileChangeRow
              key={file.path}
              file={file}
              onSelect={(p) => onSelectFile?.(repo.repoName, p)}
            />
          ))}
        </div>
      )}

      {expanded && repo.files.length === 0 && (
        <div className="border-t border-border/30 px-3 py-3 text-center text-xs text-muted-foreground">
          <T>No changes</T>
        </div>
      )}
    </div>
  );
}

function StatusDot({ repo }: { readonly repo: RepoChangeSet }) {
  const hasChanges = repo.files.length > 0;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className={cn("size-2 shrink-0 rounded-full", hasChanges ? "bg-warning" : "bg-success")}
          />
        }
      />
      <TooltipPopup>{hasChanges ? <T>Uncommitted changes</T> : <T>Clean</T>}</TooltipPopup>
    </Tooltip>
  );
}

function PRPlanDialog({
  diff,
  featureDescription,
  onConfirm,
  onCancel,
}: {
  readonly diff: MultiRepoDiff;
  readonly featureDescription: string;
  readonly onConfirm: (plan: MultiRepoPRPlan) => void;
  readonly onCancel: () => void;
}) {
  const gt = useGT();
  const [titles, setTitles] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const repo of diff.repos) {
      if (repo.files.length > 0) {
        map[repo.repoName] = `${featureDescription} (${repo.repoName})`;
      }
    }
    return map;
  });

  const reposWithChanges = diff.repos.filter((r) => r.files.length > 0);

  const handleConfirm = () => {
    onConfirm({
      workspaceId: diff.workspaceId,
      featureDescription: featureDescription as MultiRepoPRPlan["featureDescription"],
      repos: reposWithChanges.map((repo) => ({
        repoName: repo.repoName,
        repoPath: repo.repoPath,
        branch: repo.branch,
        baseBranch: "main" as MultiRepoPRPlan["repos"][0]["baseBranch"],
        title: (titles[repo.repoName] ?? repo.repoName) as MultiRepoPRPlan["repos"][0]["title"],
        body: "",
      })),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="mx-4 w-full max-w-lg rounded-xl border border-border bg-popover p-4 shadow-xl">
        <h3 className="mb-3 text-base font-semibold">
          <T>Create PRs for all repos</T>
        </h3>

        <div className="mb-3 space-y-2">
          {reposWithChanges.map((repo) => (
            <div key={repo.repoName} className="rounded-lg border border-border/50 p-2.5">
              <div className="mb-1.5 flex items-center gap-2">
                <span className="text-sm font-medium">{repo.repoName}</span>
                <Badge variant="outline" size="sm">
                  {repo.branch}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  <T>→ main</T>
                </span>
              </div>
              <input
                type="text"
                className="w-full rounded border border-input bg-background px-2 py-1 text-sm"
                value={titles[repo.repoName] ?? ""}
                onChange={(e) =>
                  setTitles((prev) => ({ ...prev, [repo.repoName]: e.target.value }))
                }
                placeholder={gt`PR title`}
              />
            </div>
          ))}
        </div>

        <p className="mb-3 text-xs text-muted-foreground">
          <T>PRs will be cross-linked in their descriptions.</T>
        </p>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent"
            onClick={onCancel}
          >
            <T>Cancel</T>
          </button>
          <button
            type="button"
            className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:bg-primary/90"
            onClick={handleConfirm}
          >
            {gt`${plural(
              { count: reposWithChanges.length },
              {
                one: part`Create ${{ count: reposWithChanges.length }} PR`,
                other: part`Create ${{ count: reposWithChanges.length }} PRs`,
              },
            )}`}
          </button>
        </div>
      </div>
    </div>
  );
}

type ViewMode = "grouped" | "flat";

export function MultiRepoDiffView({
  diff,
  onSelectFile,
  onCreatePRs,
}: {
  readonly diff: MultiRepoDiff;
  readonly onSelectFile?: (repoName: string, filePath: string) => void;
  readonly onCreatePRs?: (plan: MultiRepoPRPlan) => void;
}) {
  const gt = useGT();
  const [viewMode, setViewMode] = useState<ViewMode>("grouped");
  const [showPRDialog, setShowPRDialog] = useState(false);

  const reposWithChanges = diff.repos.filter((r) => r.files.length > 0);

  const allFiles = diff.repos
    .flatMap((repo) => repo.files.map((file) => ({ ...file, repoName: repo.repoName })))
    .sort((a, b) => a.path.localeCompare(b.path));

  return (
    <div className="flex flex-col gap-3">
      {/* Action bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-foreground">
            {diff.repos.length} {diff.repos.length === 1 ? <T>repo</T> : <T>repos</T>}
          </span>
          <span className="text-xs text-muted-foreground">
            <span className="text-success">+{diff.totalInsertions}</span>{" "}
            <span className="text-destructive">-{diff.totalDeletions}</span>
            <T> in </T>
            {diff.totalFiles} {diff.totalFiles === 1 ? <T>file</T> : <T>files</T>}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* View toggle */}
          <div className="flex rounded-md border border-input">
            <button
              type="button"
              className={cn(
                "rounded-l-md px-2.5 py-1 text-xs",
                viewMode === "grouped"
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent/50",
              )}
              onClick={() => setViewMode("grouped")}
            >
              <T>By repo</T>
            </button>
            <button
              type="button"
              className={cn(
                "rounded-r-md px-2.5 py-1 text-xs",
                viewMode === "flat"
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent/50",
              )}
              onClick={() => setViewMode("flat")}
            >
              <T>All files</T>
            </button>
          </div>

          {/* Create PRs button */}
          {reposWithChanges.length > 0 && onCreatePRs && (
            <button
              type="button"
              className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
              onClick={() => setShowPRDialog(true)}
            >
              {reposWithChanges.length === diff.repos.length
                ? gt`${plural(
                    { count: reposWithChanges.length },
                    {
                      one: part`Create PRs for all ${{ count: reposWithChanges.length }} repo`,
                      other: part`Create PRs for all ${{ count: reposWithChanges.length }} repos`,
                    },
                  )}`
                : gt`${plural(
                    { count: reposWithChanges.length },
                    {
                      one: part`Create PRs for ${{ count: reposWithChanges.length }} repo`,
                      other: part`Create PRs for ${{ count: reposWithChanges.length }} repos`,
                    },
                  )}`}
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      {viewMode === "grouped" ? (
        <div className="space-y-2">
          {diff.repos.map((repo) => (
            <RepoSection
              key={repo.repoName}
              repo={repo}
              {...(onSelectFile ? { onSelectFile } : {})}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-border/50 bg-card px-1 py-1">
          {allFiles.map((file) => (
            <div key={`${file.repoName}/${file.path}`} className="flex items-center gap-1">
              <Badge variant="outline" size="sm" className="shrink-0">
                {file.repoName}
              </Badge>
              <FileChangeRow file={file} onSelect={(p) => onSelectFile?.(file.repoName, p)} />
            </div>
          ))}
          {allFiles.length === 0 && (
            <div className="px-3 py-3 text-center text-xs text-muted-foreground">
              <T>No changes across any repository</T>
            </div>
          )}
        </div>
      )}

      {/* PR Plan dialog */}
      {showPRDialog && (
        <PRPlanDialog
          diff={diff}
          featureDescription=""
          onConfirm={(plan) => {
            setShowPRDialog(false);
            onCreatePRs?.(plan);
          }}
          onCancel={() => setShowPRDialog(false)}
        />
      )}
    </div>
  );
}
