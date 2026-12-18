import { useRef } from "react";
import { useGT } from "gt-react";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

type CallState = "connecting" | "active" | "ended";
type SpeakingState = "idle" | "listening" | "speaking";

interface TranscriptEntry {
  readonly id: string;
  readonly role: "user" | "assistant";
  readonly text: string;
  readonly timestamp: Date;
}

interface PendingApproval {
  readonly id: string;
  readonly summary: string;
  readonly confirmationRequired: boolean;
  readonly awaitingConfirmation: boolean;
}

interface CallScreenProps {
  readonly threadId: string;
  readonly threadTitle: string;
  readonly onEndCall: () => void;
  readonly onApprove: (approvalId: string) => void;
  readonly onDeny: (approvalId: string) => void;
  readonly onSendMessage: (text: string) => void;
  readonly callState: CallState;
  readonly speakingState: SpeakingState;
  readonly muted: boolean;
  readonly speakerOn: boolean;
  readonly onToggleMute: () => void;
  readonly onToggleSpeaker: () => void;
  readonly transcript: readonly TranscriptEntry[];
  readonly pendingApproval: PendingApproval | null;
  readonly minimized?: boolean;
  readonly onToggleMinimize?: () => void;
}

function WaveformIndicator({ active, className }: { active: boolean; className?: string }) {
  const bars = [0, 1, 2, 3, 4] as const;
  return (
    <div className={cn("flex items-end gap-0.5", className)}>
      {bars.map((i) => (
        <div
          key={i}
          className={cn(
            "w-0.5 rounded-full bg-current transition-all duration-150",
            active ? "h-2 animate-pulse" : "h-1",
          )}
          style={active ? { animationDelay: `${i * 80}ms` } : undefined}
        />
      ))}
    </div>
  );
}

function ApprovalCard({
  approval,
  onApprove,
  onDeny,
}: {
  approval: PendingApproval;
  onApprove: () => void;
  onDeny: () => void;
}) {
  const gt = useGT();
  return (
    <div className="mx-4 rounded-xl border border-warning/30 bg-warning/5 p-4">
      <div className="mb-1 flex items-center gap-2">
        <div className="size-2 animate-pulse rounded-full bg-warning" />
        <span className="text-xs font-medium text-warning">
          {approval.awaitingConfirmation ? gt`Confirm approval` : gt`Approval needed`}
        </span>
      </div>

      <p className="mb-3 text-sm text-foreground">{approval.summary}</p>

      {approval.awaitingConfirmation ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {gt`Say "confirm approve" or tap to confirm`}
          </p>
          <div className="flex gap-2">
            <Button variant="default" size="sm" onClick={onApprove}>
              {gt`Confirm approve`}
            </Button>
            <Button variant="outline" size="sm" onClick={onDeny}>
              {gt`Cancel`}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button variant="default" size="sm" onClick={onApprove}>
            {gt`Approve`}
          </Button>
          <Button variant="outline" size="sm" onClick={onDeny}>
            {gt`Deny`}
          </Button>
        </div>
      )}

      {approval.confirmationRequired && !approval.awaitingConfirmation && (
        <p className="mt-2 text-xs text-muted-foreground">
          {gt`Destructive action: requires voice or tap confirmation`}
        </p>
      )}
    </div>
  );
}

function FloatingCallBar({
  threadTitle,
  speakingState,
  callState,
  onExpand,
  onEndCall,
}: {
  threadTitle: string;
  speakingState: SpeakingState;
  callState: CallState;
  onExpand: () => void;
  onEndCall: () => void;
}) {
  const gt = useGT();
  return (
    <button
      onClick={onExpand}
      type="button"
      className="fixed top-4 right-4 left-4 z-50 flex items-center gap-3 rounded-2xl bg-primary px-4 py-3 text-primary-foreground shadow-xl"
    >
      <div className="flex flex-1 items-center gap-3 overflow-hidden">
        <div
          className={cn(
            "size-3 rounded-full",
            callState === "active" ? "bg-success" : "bg-warning",
          )}
        />
        <span className="truncate text-sm font-medium">{threadTitle}</span>
        {speakingState !== "idle" && (
          <WaveformIndicator active className="text-primary-foreground/70" />
        )}
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onEndCall();
        }}
        type="button"
        className="rounded-full bg-destructive px-3 py-1 text-xs font-medium text-destructive-foreground"
      >
        {gt`End`}
      </button>
    </button>
  );
}

export function CallScreen({
  threadId: _threadId,
  threadTitle,
  onEndCall,
  onApprove,
  onDeny,
  onSendMessage: _onSendMessage,
  callState,
  speakingState,
  muted,
  speakerOn,
  onToggleMute,
  onToggleSpeaker,
  transcript,
  pendingApproval,
  minimized = false,
  onToggleMinimize,
}: CallScreenProps) {
  const gt = useGT();
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  const scrollToEnd = () => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  if (minimized) {
    return (
      <FloatingCallBar
        threadTitle={threadTitle}
        speakingState={speakingState}
        callState={callState}
        onExpand={() => onToggleMinimize?.()}
        onEndCall={onEndCall}
      />
    );
  }

  const speakingLabel =
    speakingState === "listening"
      ? gt`Listening`
      : speakingState === "speaking"
        ? gt`Speaking`
        : gt`Ready`;

  const statusLabel =
    callState === "connecting"
      ? gt`Connecting...`
      : callState === "active"
        ? gt`Call active`
        : gt`Call ended`;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-background" onTransitionEnd={scrollToEnd}>
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-3 overflow-hidden">
          {onToggleMinimize && (
            <Button variant="ghost" size="icon-xs" onClick={onToggleMinimize}>
              <ChevronDownIcon />
            </Button>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{threadTitle}</h2>
            <p className="text-xs text-muted-foreground">{statusLabel}</p>
          </div>
        </div>
        {callState === "active" && (
          <div
            className={cn(
              "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
              speakingState === "listening"
                ? "bg-accent/10 text-accent"
                : speakingState === "speaking"
                  ? "bg-success/10 text-success"
                  : "bg-muted text-muted-foreground",
            )}
          >
            <WaveformIndicator active={speakingState !== "idle"} />
            {speakingLabel}
          </div>
        )}
      </div>

      {callState === "connecting" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <div className="size-16 animate-pulse rounded-full bg-primary/10" />
          <p className="text-sm text-muted-foreground">{gt`Starting call with agent...`}</p>
        </div>
      )}

      {callState !== "connecting" && (
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {transcript.length === 0 && (
            <div className="flex h-full items-center justify-center">
              <p className="text-sm text-muted-foreground">
                {speakingState === "listening"
                  ? gt`Listening... speak to your agent`
                  : gt`Waiting for agent response...`}
              </p>
            </div>
          )}

          <div className="space-y-3">
            {transcript.map((entry) => (
              <div
                key={entry.id}
                className={cn("flex", entry.role === "user" ? "justify-end" : "justify-start")}
              >
                <div
                  className={cn(
                    "max-w-[80%] rounded-2xl px-3.5 py-2.5",
                    entry.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-foreground",
                  )}
                >
                  <p className="text-sm">{entry.text}</p>
                  <p
                    className={cn(
                      "mt-1 text-3xs",
                      entry.role === "user"
                        ? "text-primary-foreground/60"
                        : "text-muted-foreground",
                    )}
                  >
                    {entry.timestamp.toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </div>
        </div>
      )}

      {pendingApproval && callState === "active" && (
        <ApprovalCard
          approval={pendingApproval}
          onApprove={() => onApprove(pendingApproval.id)}
          onDeny={() => onDeny(pendingApproval.id)}
        />
      )}

      {callState === "active" && (
        <div className="border-t px-4 pb-6 pt-4">
          <div className="flex items-center justify-center gap-6">
            <button
              onClick={onToggleMute}
              type="button"
              className={cn(
                "flex size-14 items-center justify-center rounded-full transition-colors",
                muted ? "bg-destructive/10 text-destructive" : "bg-muted text-foreground",
              )}
              aria-label={muted ? gt`Unmute` : gt`Mute`}
            >
              {muted ? <MicOffIcon /> : <MicIcon />}
            </button>

            <button
              onClick={onEndCall}
              type="button"
              className="flex size-16 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow-lg"
              aria-label={gt`End call`}
            >
              <PhoneOffIcon />
            </button>

            <button
              onClick={onToggleSpeaker}
              type="button"
              className={cn(
                "flex size-14 items-center justify-center rounded-full transition-colors",
                !speakerOn ? "bg-muted/50 text-muted-foreground" : "bg-muted text-foreground",
              )}
              aria-label={speakerOn ? gt`Speaker off` : gt`Speaker on`}
            >
              {speakerOn ? <SpeakerIcon /> : <SpeakerOffIcon />}
            </button>
          </div>
        </div>
      )}

      {callState === "ended" && (
        <div className="border-t px-4 pb-6 pt-4">
          <p className="mb-3 text-center text-sm text-muted-foreground">{gt`Call ended`}</p>
          <Button variant="outline" className="w-full" onClick={onEndCall}>
            {gt`Close`}
          </Button>
        </div>
      )}
    </div>
  );
}

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="size-4">
      <path
        d="M4 6l4 4 4-4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-6">
      <path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" fill="currentColor" />
      <path
        d="M19 10v2a7 7 0 01-14 0v-2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M12 19v4m-4 0h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function MicOffIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-6">
      <path
        d="M15 9.34V4a3 3 0 00-5.94-.6M9 9v3a3 3 0 005.12 2.12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M19 10v2a7 7 0 01-11.08 5.69M5 10v2a7 7 0 00.68 3"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M12 19v4m-4 0h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M1 1l22 22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function PhoneOffIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-6">
      <path
        d="M10.68 13.31a16 16 0 003.41 2.6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 004.73.89 2 2 0 012 2v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.42 19.42 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 015.33 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L9.31 9.91"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M23 1L1 23" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SpeakerIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-6">
      <path d="M11 5L6 9H2v6h4l5 4V5z" fill="currentColor" />
      <path
        d="M15.54 8.46a5 5 0 010 7.07M19.07 4.93a10 10 0 010 14.14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SpeakerOffIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-6">
      <path d="M11 5L6 9H2v6h4l5 4V5z" fill="currentColor" />
      <path d="M23 9l-6 6M17 9l6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
