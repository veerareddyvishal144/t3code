import type { BlameEntry, UnknownBlameEntry } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { memo, useRef, useState } from "react";

const PROVIDER_COLORS: Record<string, string> = {
  claude: "bg-orange-400",
  codex: "bg-green-400",
  grok: "bg-blue-400",
  cursor: "bg-purple-400",
  opencode: "bg-cyan-400",
  antigravity: "bg-pink-400",
  pi: "bg-yellow-400",
  muse: "bg-rose-400",
};

function providerColor(provider: string): string {
  const key = provider.toLowerCase().replace(/[^a-z]/g, "");
  for (const [name, color] of Object.entries(PROVIDER_COLORS)) {
    if (key.includes(name)) return color;
  }
  return "bg-muted-foreground/40";
}

function formatTimestamp(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

interface BlameGutterProps {
  readonly entries: readonly BlameEntry[];
  readonly unknownEntries: readonly UnknownBlameEntry[];
  readonly totalLines: number;
  readonly onNavigateToThread?: (threadId: string, runOrdinal: number) => void;
}

interface LineAttribution {
  readonly entry: BlameEntry | null;
  readonly isUnknown: boolean;
}

export const BlameGutter = memo(function BlameGutter({
  entries,
  unknownEntries,
  totalLines,
  onNavigateToThread,
}: BlameGutterProps) {
  const [hoveredLine, setHoveredLine] = useState<number | null>(null);
  const [tooltipPosition, setTooltipPosition] = useState<{ x: number; y: number } | null>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const lineMap = new Map<number, LineAttribution>();
  for (const entry of entries) {
    const start = entry.startLine as number;
    const end = entry.endLine as number;
    for (let line = start; line <= end; line++) {
      lineMap.set(line, { entry, isUnknown: false });
    }
  }
  for (const entry of unknownEntries) {
    const start = entry.startLine as number;
    const end = entry.endLine as number;
    for (let line = start; line <= end; line++) {
      if (!lineMap.has(line)) {
        lineMap.set(line, { entry: null, isUnknown: true });
      }
    }
  }

  const handleMouseEnter = (line: number, event: React.MouseEvent) => {
    setHoveredLine(line);
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    setTooltipPosition({ x: rect.right + 8, y: rect.top });
  };

  const handleMouseLeave = () => {
    setHoveredLine(null);
    setTooltipPosition(null);
  };

  const handleClick = (line: number) => {
    const attribution = lineMap.get(line);
    if (attribution?.entry && onNavigateToThread) {
      onNavigateToThread(
        attribution.entry.threadId as string,
        attribution.entry.runOrdinal as number,
      );
    }
  };

  const hoveredAttribution = hoveredLine !== null ? lineMap.get(hoveredLine) : null;

  const specs: Array<{ readonly line: number }> = [];
  for (let line = 1; line <= totalLines; line++) {
    specs.push({ line });
  }
  const rows = specs.map((spec) => {
    const line = spec.line;
    const attribution = lineMap.get(line);
    const colorClass = attribution?.entry
      ? providerColor(attribution.entry.provider as string)
      : attribution?.isUnknown
        ? "bg-muted-foreground/20"
        : "bg-transparent";
    return (
      <div
        key={line}
        className="group flex h-5 cursor-pointer items-center px-0.5"
        onMouseEnter={(e) => handleMouseEnter(line, e)}
        onMouseLeave={handleMouseLeave}
        onClick={() => handleClick(line)}
      >
        <div
          className={`h-3 w-1.5 rounded-sm transition-opacity ${colorClass} ${
            hoveredLine === line ? "opacity-100" : "opacity-60 group-hover:opacity-80"
          }`}
        />
      </div>
    );
  });

  return (
    <div ref={gutterRef} className="relative select-none">
      <div className="flex flex-col">{rows}</div>

      {hoveredLine !== null && hoveredAttribution && tooltipPosition && (
        <BlameTooltip attribution={hoveredAttribution} position={tooltipPosition} />
      )}
    </div>
  );
});

interface BlameTooltipProps {
  readonly attribution: LineAttribution;
  readonly position: { x: number; y: number };
}

function BlameTooltip({ attribution, position }: BlameTooltipProps) {
  const gt = useGT();
  if (attribution.isUnknown || !attribution.entry) {
    return (
      <div
        className="pointer-events-none fixed z-50 rounded-md border border-border bg-popover px-3 py-2 text-xs text-muted-foreground shadow-md"
        style={{ left: position.x, top: position.y }}
      >
        <span className="italic">{gt`local / unknown`}</span>
      </div>
    );
  }

  const entry = attribution.entry;
  const timestamp = formatTimestamp(new Date(entry.capturedAt as unknown as string));
  const snippet = entry.promptSnippet
    ? (entry.promptSnippet as string).length > 80
      ? `${(entry.promptSnippet as string).slice(0, 77)}…`
      : entry.promptSnippet
    : null;

  return (
    <div
      className="pointer-events-none fixed z-50 max-w-xs rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-md"
      style={{ left: position.x, top: position.y }}
    >
      <div className="flex items-center gap-1.5">
        <div className={`h-2 w-2 rounded-full ${providerColor(entry.provider as string)}`} />
        <span className="font-medium text-foreground">{entry.model as string}</span>
      </div>
      <div className="mt-1 text-muted-foreground">
        {entry.threadTitle as string}
        <span className="mx-1">·</span>
        {gt`turn`} {entry.runOrdinal as number}
        <span className="mx-1">·</span>
        {timestamp}
      </div>
      {snippet && (
        <div className="mt-1.5 border-t border-border pt-1.5 text-muted-foreground/80">
          {snippet as string}
        </div>
      )}
    </div>
  );
}
