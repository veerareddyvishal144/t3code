import { useGT } from "gt-react";
import { useState } from "react";

import type { VerifyBundle, VerifyResultStatus, VerifyStepEvidence } from "@t3tools/contracts";
import { Badge } from "~/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "~/components/ui/collapsible";

import { cn } from "~/lib/utils";

const STATUS_CONFIG: Record<
  VerifyResultStatus,
  { variant: "success" | "destructive" | "warning" | "info"; icon: string }
> = {
  verified: { variant: "success", icon: "✓" },
  failed: { variant: "destructive", icon: "✗" },
  stale: { variant: "warning", icon: "⟳" },
  running: { variant: "info", icon: "⋯" },
};

function StepRow({ evidence }: { evidence: VerifyStepEvidence }) {
  const gt = useGT();
  const passed = evidence.exitCode === 0;

  return (
    <Collapsible>
      <CollapsibleTrigger
        className={cn(
          "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors",
          "hover:bg-muted/50",
        )}
      >
        <span
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-medium",
            passed
              ? "bg-success/12 text-success-foreground"
              : "bg-destructive/12 text-destructive-foreground",
          )}
        >
          {passed ? "✓" : "✗"}
        </span>
        <span className="min-w-0 flex-1 truncate font-mono text-xs">
          {evidence.stepName as string}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {formatDuration(evidence.durationMs)}
        </span>
        <span className="shrink-0 font-mono text-xs text-muted-foreground">
          {gt`exit`} {evidence.exitCode}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mx-3 mb-2 overflow-hidden rounded-md border bg-muted/30">
          <div className="flex items-center justify-between border-b px-3 py-1.5">
            <code className="text-xs text-muted-foreground">$ {evidence.command as string}</code>
            {evidence.logTruncated && (
              <Badge variant="warning" size="sm">
                {gt`truncated`}
              </Badge>
            )}
          </div>
          <pre className="max-h-60 overflow-auto p-3 text-xs leading-relaxed text-foreground/80">
            {evidence.log as string}
          </pre>
        </div>
        {(evidence.screenshots?.length ?? 0) > 0 && (
          <div className="mx-3 mb-2 flex gap-2 overflow-x-auto">
            {evidence.screenshots.map((ss) => (
              <ScreenshotThumb
                key={ss.attachmentId as string}
                attachmentId={ss.attachmentId as string}
              />
            ))}
          </div>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

function ScreenshotThumb({ attachmentId }: { attachmentId: string }) {
  const gt = useGT();
  const [expanded, setExpanded] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setExpanded(true)}
        className="shrink-0 overflow-hidden rounded-md border transition-shadow hover:shadow-md"
      >
        <img
          src={`/api/attachments/${attachmentId}`}
          alt={gt`Verification screenshot`}
          className="h-20 w-auto object-cover"
        />
      </button>
      {expanded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
          onClick={() => setExpanded(false)}
          onKeyDown={(e) => e.key === "Escape" && setExpanded(false)}
          role="dialog"
          tabIndex={-1}
        >
          <img
            src={`/api/attachments/${attachmentId}`}
            alt={gt`Verification screenshot (full)`}
            className="max-h-[90vh] max-w-[90vw] rounded-lg shadow-xl"
          />
        </div>
      )}
    </>
  );
}

interface VerifyCardProps {
  bundle: VerifyBundle;
  onReverify?: () => void;
  onJumpToFailure?: (stepName: string) => void;
}

export function VerifyCard({ bundle, onReverify, onJumpToFailure }: VerifyCardProps) {
  const gt = useGT();
  const config = STATUS_CONFIG[bundle.status];
  const statusLabel =
    bundle.status === "verified"
      ? gt`Verified`
      : bundle.status === "failed"
        ? gt`Failed`
        : bundle.status === "stale"
          ? gt`Stale`
          : gt`Running`;
  const failedSteps = bundle.steps.filter((s) => s.exitCode !== 0);

  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border",
        bundle.status === "verified" && "border-success/30",
        bundle.status === "failed" && "border-destructive/30",
        bundle.status === "stale" && "border-warning/30",
        bundle.status === "running" && "border-info/30",
      )}
    >
      <div
        className={cn(
          "flex items-center gap-2 px-4 py-3",
          bundle.status === "verified" && "bg-success/6",
          bundle.status === "failed" && "bg-destructive/6",
          bundle.status === "stale" && "bg-warning/6",
          bundle.status === "running" && "bg-info/6",
        )}
      >
        <Badge variant={config.variant} size="default">
          {config.icon} {statusLabel}
        </Badge>
        <span className="flex-1 text-sm font-medium">{gt`Proof of Work`}</span>
        <span className="text-xs text-muted-foreground">
          {bundle.steps.length} {gt`steps`}
          {" · "}
          {formatDuration(bundle.totalDurationMs)}
        </span>
      </div>

      <div className="divide-y">
        {bundle.steps.map((evidence) => (
          <StepRow
            key={`${evidence.stepName as string}:${evidence.command as string}`}
            evidence={evidence}
          />
        ))}
      </div>

      <div className="flex items-center gap-3 border-t bg-muted/20 px-4 py-2.5">
        <code className="text-xs text-muted-foreground">
          {(bundle.commitHash as string).slice(0, 8)}
        </code>
        {bundle.fixAttempt !== undefined && bundle.fixAttempt > 0 && (
          <span className="text-xs text-muted-foreground">
            {gt`attempt`} #{bundle.fixAttempt}
          </span>
        )}
        <div className="flex-1" />
        {failedSteps.length > 0 && onJumpToFailure && (
          <button
            type="button"
            className="text-xs font-medium text-destructive-foreground hover:underline"
            onClick={() => onJumpToFailure(failedSteps[0]!.stepName as string)}
          >
            {gt`Why?`}
          </button>
        )}
        {bundle.status !== "running" && onReverify && (
          <button
            type="button"
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              "border bg-background hover:bg-muted",
            )}
            onClick={onReverify}
          >
            {gt`Re-verify`}
          </button>
        )}
      </div>
    </div>
  );
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = Math.floor(ms / 60_000);
  const secs = Math.round((ms % 60_000) / 1000);
  return `${mins}m${secs}s`;
}
