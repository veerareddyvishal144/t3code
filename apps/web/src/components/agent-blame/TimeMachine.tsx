import type { CheckpointTimeline, TimelineEntry } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { memo, useState } from "react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

const PROVIDER_COLORS: Record<string, string> = {
  claude: "bg-orange-400 border-orange-500",
  codex: "bg-green-400 border-green-500",
  grok: "bg-blue-400 border-blue-500",
  cursor: "bg-purple-400 border-purple-500",
  opencode: "bg-cyan-400 border-cyan-500",
  antigravity: "bg-pink-400 border-pink-500",
  pi: "bg-yellow-400 border-yellow-500",
  muse: "bg-rose-400 border-rose-500",
};

function providerBgColor(provider: string): string {
  const key = provider.toLowerCase().replace(/[^a-z]/g, "");
  for (const [name, colors] of Object.entries(PROVIDER_COLORS)) {
    if (key.includes(name)) return colors;
  }
  return "bg-muted-foreground/40 border-muted-foreground/60";
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatDateShort(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(date);
}

interface TimelineFilters {
  threadId: string | null;
  model: string | null;
  dateRange: { start: Date | null; end: Date | null };
}

interface TimeMachineProps {
  readonly timeline: CheckpointTimeline;
  readonly onSelectCheckpoint?: (entry: TimelineEntry) => void;
  readonly onNavigateToThread?: (threadId: string, runOrdinal: number | null) => void;
  readonly onRestore?: (checkpointId: string, branchName?: string) => void;
}

export const TimeMachine = memo(function TimeMachine({
  timeline,
  onSelectCheckpoint,
  onNavigateToThread,
  onRestore,
}: TimeMachineProps) {
  const gt = useGT();
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [filters, setFilters] = useState<TimelineFilters>({
    threadId: null,
    model: null,
    dateRange: { start: null, end: null },
  });

  const threads = new Map<string, string>();
  for (const entry of timeline.entries) {
    threads.set(entry.threadId as string, entry.threadTitle as string);
  }
  const uniqueThreads: Array<[string, string]> = [...threads.entries()];

  const modelSet = new Set<string>();
  for (const entry of timeline.entries) {
    modelSet.add(entry.model as string);
  }
  const uniqueModels: string[] = [...modelSet].sort();

  const filteredEntries = timeline.entries.filter((entry) => {
    if (filters.threadId && (entry.threadId as string) !== filters.threadId) return false;
    if (filters.model && (entry.model as string) !== filters.model) return false;
    return true;
  });

  const selectedEntry = selectedIndex !== null ? (filteredEntries[selectedIndex] ?? null) : null;
  const hoveredEntry = hoveredIndex !== null ? (filteredEntries[hoveredIndex] ?? null) : null;

  const handleDotClick = (index: number) => {
    setSelectedIndex(index);
    const entry = filteredEntries[index];
    if (entry && onSelectCheckpoint) {
      onSelectCheckpoint(entry);
    }
  };

  const handleRestore = () => {
    if (selectedEntry && onRestore) {
      onRestore(selectedEntry.checkpointId as string);
    }
  };

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">
          <T>Time Machine</T>
        </h2>
        <span className="text-xs text-muted-foreground">
          {filteredEntries.length} {gt`checkpoints`}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground"
          value={filters.threadId ?? ""}
          onChange={(e) => setFilters((f) => ({ ...f, threadId: e.target.value || null }))}
        >
          <option value="">{gt`All threads`}</option>
          {uniqueThreads.map(([id, title]: [string, string]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
        <select
          className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground"
          value={filters.model ?? ""}
          onChange={(e) => setFilters((f) => ({ ...f, model: e.target.value || null }))}
        >
          <option value="">{gt`All models`}</option>
          {uniqueModels.map((model: string) => (
            <option key={model} value={model}>
              {model}
            </option>
          ))}
        </select>
      </div>

      <div className="relative">
        <div className="h-1 w-full rounded-full bg-border" />
        <div className="relative -mt-2.5 flex items-center justify-between px-1">
          {filteredEntries.map((entry: TimelineEntry, i: number) => {
            const isSelected = selectedIndex === i;
            const isHovered = hoveredIndex === i;
            const colors = providerBgColor(entry.provider as string);

            return (
              <div
                key={entry.checkpointId as string}
                className="relative flex flex-col items-center"
                style={{
                  left: `${(i / Math.max(filteredEntries.length - 1, 1)) * 100}%`,
                  position: filteredEntries.length > 1 ? "absolute" : "relative",
                }}
              >
                <button
                  className={`rounded-full border-2 transition-all ${colors} ${
                    isSelected ? "h-4 w-4 shadow-sm" : isHovered ? "h-3.5 w-3.5" : "h-2.5 w-2.5"
                  }`}
                  onClick={() => handleDotClick(i)}
                  onMouseEnter={() => setHoveredIndex(i)}
                  onMouseLeave={() => setHoveredIndex(null)}
                />
              </div>
            );
          })}
        </div>

        {filteredEntries.length > 0 && (
          <div className="mt-2 flex justify-between text-3xs text-muted-foreground">
            <span>
              {formatDateShort(new Date(filteredEntries[0]!.capturedAt as unknown as string))}
            </span>
            {filteredEntries.length > 1 && (
              <span>
                {formatDateShort(
                  new Date(
                    filteredEntries[filteredEntries.length - 1]!.capturedAt as unknown as string,
                  ),
                )}
              </span>
            )}
          </div>
        )}
      </div>

      {hoveredEntry && hoveredIndex !== selectedIndex && <TimelineTooltip entry={hoveredEntry} />}

      {selectedEntry && (
        <CheckpointDetail
          entry={selectedEntry}
          {...(onNavigateToThread ? { onNavigateToThread } : {})}
          onRestore={handleRestore}
        />
      )}
    </div>
  );
});

function TimelineTooltip({ entry }: { entry: TimelineEntry }) {
  const gt = useGT();
  const timestamp = formatDate(new Date(entry.capturedAt as unknown as string));
  const colors = providerBgColor(entry.provider as string).split(" ")[0]!;

  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-sm">
      <div className="flex items-center gap-1.5">
        <div className={`h-2 w-2 rounded-full ${colors}`} />
        <span className="font-medium">{entry.model as string}</span>
        <span className="text-muted-foreground">· {timestamp}</span>
      </div>
      <div className="mt-1 text-muted-foreground">{entry.threadTitle as string}</div>
      <div className="mt-0.5 text-muted-foreground/70">
        {entry.changedFileCount as number} {gt`files changed`}
      </div>
    </div>
  );
}

function CheckpointDetail({
  entry,
  onNavigateToThread,
  onRestore,
}: {
  entry: TimelineEntry;
  onNavigateToThread?: (threadId: string, runOrdinal: number | null) => void;
  onRestore?: () => void;
}) {
  const gt = useGT();
  const timestamp = formatDate(new Date(entry.capturedAt as unknown as string));
  const colors = providerBgColor(entry.provider as string).split(" ")[0]!;

  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-1.5">
            <div className={`h-2.5 w-2.5 rounded-full ${colors}`} />
            <span className="text-sm font-medium text-foreground">{entry.model as string}</span>
          </div>
          <div className="mt-1 text-xs text-muted-foreground">{timestamp}</div>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-3xs font-medium ${
            entry.status === "ready"
              ? "bg-success/10 text-success"
              : "bg-destructive/10 text-destructive"
          }`}
        >
          {entry.status}
        </span>
      </div>

      <button
        className="mt-2 text-xs text-primary hover:underline"
        onClick={() =>
          onNavigateToThread?.(entry.threadId as string, entry.runOrdinal as number | null)
        }
      >
        {entry.threadTitle as string}
        {entry.runOrdinal !== null && ` · ${gt`turn`} ${entry.runOrdinal as number}`}
      </button>

      {(entry.changedFiles as readonly string[]).length > 0 && (
        <div className="mt-2 border-t border-border pt-2">
          <div className="text-3xs font-medium uppercase tracking-wider text-muted-foreground">
            <T>Changed files</T>
          </div>
          <ul className="mt-1 space-y-0.5">
            {(entry.changedFiles as readonly string[]).slice(0, 8).map((file: string) => (
              <li key={file} className="truncate text-xs text-muted-foreground">
                <Tooltip>
                  <TooltipTrigger render={<span className="truncate">{file}</span>} />
                  <TooltipPopup side="top">{file}</TooltipPopup>
                </Tooltip>
              </li>
            ))}
            {(entry.changedFiles as readonly string[]).length > 8 && (
              <li className="text-xs text-muted-foreground/60">
                +{(entry.changedFiles as readonly string[]).length - 8} {gt`more`}
              </li>
            )}
          </ul>
        </div>
      )}

      {onRestore && (
        <button
          className="mt-3 w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          onClick={onRestore}
        >
          <T>Restore to new branch</T>
        </button>
      )}
    </div>
  );
}
