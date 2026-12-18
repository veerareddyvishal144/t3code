import { useGT, useMessages } from "gt-react";
import { useState } from "react";

import type {
  CheckpointId,
  EnvironmentId,
  ProjectId,
  RuntimeRequestId,
  ThreadId,
  VerifyBundle,
} from "@t3tools/contracts";

import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { BlameGutter } from "../agent-blame/BlameGutter";
import { TimeMachine } from "../agent-blame/TimeMachine";
import { CallScreen } from "../call-mode/CallScreen";
import { MultiRepoDiffView } from "../multi-repo/MultiRepoDiffView";
import { VerifyCard } from "../proof-of-work/VerifyCard";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

interface WorkbenchPanelProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly projectId: ProjectId;
}

function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border bg-card">
      <button
        type="button"
        className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium"
        onClick={() => setOpen((value) => !value)}
      >
        {title}
        <span aria-hidden>{open ? "▾" : "▸"}</span>
      </button>
      {open ? <div className="border-t px-3 py-3">{children}</div> : null}
    </div>
  );
}

function ProofSection({ environmentId, threadId }: Omit<WorkbenchPanelProps, "projectId">) {
  const gt = useGT();
  const messages = useMessages();
  const query = useEnvironmentQuery(
    serverEnvironment.proofInspect({ environmentId, input: { threadId } }),
    messages,
  );
  const runProof = useAtomCommand(serverEnvironment.proofRun);
  const [running, setRunning] = useState(false);
  const [override, setOverride] = useState<VerifyBundle | null>(null);
  const bundle = override ?? query.data?.bundle ?? null;
  const plan = query.data?.plan ?? null;

  const run = () => {
    setRunning(true);
    void runProof({ environmentId, input: { threadId } }).then((result) => {
      setRunning(false);
      if (result._tag === "Success") setOverride(result.value);
    });
  };

  return (
    <div className="space-y-2">
      {plan === null ? (
        <p className="text-xs text-muted-foreground">
          {gt`No verify plan in this workspace. Add a verify.steps array to t3.json to enable Proof of Work.`}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {plan.steps.length} {gt`steps configured`}.
        </p>
      )}
      {bundle ? <VerifyCard bundle={bundle} onReverify={run} /> : null}
      <Button size="sm" variant="outline" disabled={running} onClick={run}>
        {running ? gt`Verifying` : bundle ? gt`Re-verify` : gt`Verify now`}
      </Button>
      {query.error ? <p className="text-xs text-destructive">{query.error}</p> : null}
    </div>
  );
}

function BlameResults({
  environmentId,
  threadId,
  filePath,
}: Omit<WorkbenchPanelProps, "projectId"> & { readonly filePath: string }) {
  const gt = useGT();
  const messages = useMessages();
  const query = useEnvironmentQuery(
    serverEnvironment.agentBlameFile({ environmentId, input: { threadId, filePath } }),
    messages,
  );
  const data = query.data;
  if (query.error) return <p className="text-xs text-destructive">{query.error}</p>;
  if (!data) return <p className="text-xs text-muted-foreground">{gt`Loading attribution`}...</p>;
  return (
    <div className="space-y-2">
      <div className="max-h-40 overflow-auto">
        <BlameGutter
          entries={data.entries}
          unknownEntries={data.unknownEntries}
          totalLines={data.totalLines}
        />
      </div>
      <ul className="space-y-1 text-xs">
        {data.entries.map((entry) => (
          <li key={`${entry.startLine}-${entry.endLine}-${entry.checkpointId}`}>
            {gt`lines`} {entry.startLine}–{entry.endLine}: {entry.model} · {gt`turn`}{" "}
            {entry.runOrdinal} · {entry.threadTitle}
            {entry.promptSnippet ? ` · "${entry.promptSnippet}"` : ""}
          </li>
        ))}
        {data.unknownEntries.map((entry) => (
          <li key={`unknown-${entry.startLine}`} className="text-muted-foreground">
            {gt`lines`} {entry.startLine}–{entry.endLine}: {gt`local / unknown`}
          </li>
        ))}
      </ul>
    </div>
  );
}

function BlameSection(props: Omit<WorkbenchPanelProps, "projectId">) {
  const gt = useGT();
  const [filePath, setFilePath] = useState("");
  const [submitted, setSubmitted] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          value={filePath}
          onChange={(event) => setFilePath(event.target.value)}
          placeholder="path/to/file.ts"
          className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1 text-xs"
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!filePath.trim()}
          onClick={() => setSubmitted(filePath.trim())}
        >
          {gt`Blame`}
        </Button>
      </div>
      {submitted ? <BlameResults {...props} filePath={submitted} /> : null}
    </div>
  );
}

function TimeMachineSection(props: Omit<WorkbenchPanelProps, "projectId">) {
  const gt = useGT();
  const messages = useMessages();
  const query = useEnvironmentQuery(
    serverEnvironment.agentBlameTimeline({
      environmentId: props.environmentId,
      input: { threadId: props.threadId, repoPath: "." },
    }),
    messages,
  );
  const restore = useAtomCommand(serverEnvironment.agentBlameRestore);
  const [notice, setNotice] = useState<string | null>(null);
  if (query.error) return <p className="text-xs text-destructive">{query.error}</p>;
  if (!query.data)
    return <p className="text-xs text-muted-foreground">{gt`Loading checkpoints`}...</p>;
  return (
    <div className="space-y-2">
      <TimeMachine
        timeline={query.data}
        onRestore={(checkpointId) => {
          void restore({
            environmentId: props.environmentId,
            input: { threadId: props.threadId, checkpointId: checkpointId as CheckpointId },
          }).then((result) => {
            if (result._tag === "Success") {
              setNotice(
                `${gt`Restored to`} ${result.value.worktreePath} ${gt`on branch`} ${result.value.branchName}`,
              );
            }
          });
        }}
      />
      {notice ? <p className="text-xs text-success-foreground">{notice}</p> : null}
    </div>
  );
}

function CallSection({ environmentId, threadId }: Omit<WorkbenchPanelProps, "projectId">) {
  const gt = useGT();
  const messages = useMessages();
  const query = useEnvironmentQuery(
    serverEnvironment.callSnapshot({ environmentId, input: { threadId } }),
    messages,
  );
  const send = useAtomCommand(serverEnvironment.callSend);
  const respond = useAtomCommand(serverEnvironment.callRespond);
  const [ended, setEnded] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [confirmedId, setConfirmedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const data = query.data;
  const pending = data?.pending[0] ?? null;

  if (ended) {
    return (
      <div className="flex items-center gap-2 text-xs">
        <span className="text-muted-foreground">{gt`Call ended`}.</span>
        <Button size="sm" variant="outline" onClick={() => setEnded(false)}>
          {gt`Restart call`}
        </Button>
      </div>
    );
  }
  if (query.error) return <p className="text-xs text-destructive">{query.error}</p>;
  if (!data) return <p className="text-xs text-muted-foreground">{gt`Loading conversation`}...</p>;

  return (
    <div className="space-y-2">
      <CallScreen
        threadId={threadId}
        threadTitle={data.title}
        onEndCall={() => setEnded(true)}
        callState="active"
        speakingState="idle"
        muted={muted}
        speakerOn={speakerOn}
        onToggleMute={() => setMuted((value) => !value)}
        onToggleSpeaker={() => setSpeakerOn((value) => !value)}
        transcript={data.messages
          .filter((message) => message.role !== "system")
          .map((message) => ({
            id: message.id,
            role: message.role === "user" ? ("user" as const) : ("assistant" as const),
            text: message.text,
            timestamp: new Date(message.createdAt as string),
          }))}
        pendingApproval={
          pending
            ? {
                id: pending.id,
                summary:
                  pending.kind === "user_input"
                    ? gt`The agent is asking a question. Open the thread to read it in full.`
                    : gt`The agent is waiting for your approval.`,
                confirmationRequired: true,
                awaitingConfirmation: confirmedId === pending.id,
              }
            : null
        }
        onApprove={(approvalId) => {
          if (confirmedId !== approvalId) {
            setConfirmedId(approvalId);
            return;
          }
          void respond({
            environmentId,
            input: {
              threadId,
              requestId: approvalId as RuntimeRequestId,
              decision: "accept",
            },
          }).then((result) => {
            if (result._tag === "Success") setConfirmedId(null);
            else setError(gt`Could not approve. Answer in the thread instead.`);
          });
        }}
        onDeny={(approvalId) => {
          void respond({
            environmentId,
            input: {
              threadId,
              requestId: approvalId as RuntimeRequestId,
              decision: "decline",
            },
          }).then((result) => {
            if (result._tag === "Success") setConfirmedId(null);
            else setError(gt`Could not decline. Answer in the thread instead.`);
          });
        }}
        onSendMessage={(text) => {
          void send({ environmentId, input: { threadId, text } }).then((result) => {
            if (result._tag !== "Success") {
              setError(gt`Could not send. Answer any pending request in the thread first.`);
            } else {
              setError(null);
            }
          });
        }}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

function CloudSection({
  environmentId,
  projectId,
}: Pick<WorkbenchPanelProps, "environmentId" | "projectId">) {
  const gt = useGT();
  const messages = useMessages();
  const query = useEnvironmentQuery(
    serverEnvironment.cloudSessionsList({ environmentId, input: {} }),
    messages,
  );
  const start = useAtomCommand(serverEnvironment.cloudSessionsStart);
  const steer = useAtomCommand(serverEnvironment.cloudSessionsSteer);
  const forget = useAtomCommand(serverEnvironment.cloudSessionsForget);
  const [task, setTask] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const sessions = query.data ?? [];

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {gt`Claude cloud sessions. Live status and stop controls live on the provider website.`}
      </p>
      <div className="flex gap-2">
        <input
          value={task}
          onChange={(event) => setTask(event.target.value)}
          placeholder={gt`Task for a Claude cloud session`}
          className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1 text-xs"
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!task.trim()}
          onClick={() => {
            const text = task.trim();
            setTask("");
            void start({
              environmentId,
              input: { projectId, provider: "claude", task: text },
            }).then(() => query.refresh());
          }}
        >
          {gt`Start`}
        </Button>
      </div>
      {query.error ? <p className="text-xs text-destructive">{query.error}</p> : null}
      <ul className="space-y-2">
        {sessions.map((session) => (
          <li key={session.id} className="rounded-md border px-2 py-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">
                {session.provider} · {session.status} · {session.task}
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void forget({ environmentId, input: { id: session.id } }).then(() =>
                    query.refresh(),
                  )
                }
              >
                {gt`Forget`}
              </Button>
            </div>
            <div className="mt-1 flex gap-2">
              <input
                value={drafts[session.id] ?? ""}
                onChange={(event) =>
                  setDrafts((prev) => ({ ...prev, [session.id]: event.target.value }))
                }
                placeholder={gt`Steer with a follow-up`}
                className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1"
              />
              <Button
                size="sm"
                variant="outline"
                disabled={!(drafts[session.id] ?? "").trim()}
                onClick={() =>
                  void steer({
                    environmentId,
                    input: { id: session.id, message: (drafts[session.id] ?? "").trim() },
                  })
                }
              >
                {gt`Steer`}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {sessions.length === 0 && !query.error ? (
        <p className="text-xs text-muted-foreground">{gt`No cloud sessions yet`}.</p>
      ) : null}
    </div>
  );
}

function MultiRepoSection({ environmentId, threadId, projectId }: WorkbenchPanelProps) {
  const gt = useGT();
  const messages = useMessages();
  const discover = useEnvironmentQuery(
    serverEnvironment.multiRepoDiscover({ environmentId, input: { projectId } }),
    messages,
  );
  const diff = useEnvironmentQuery(
    serverEnvironment.multiRepoDiff({ environmentId, input: { projectId, threadId } }),
    messages,
  );
  const worktrees = useAtomCommand(serverEnvironment.multiRepoWorktrees);
  const [notice, setNotice] = useState<string | null>(null);
  const createBranch = () => {
    void worktrees({
      environmentId,
      input: { projectId, branchName: "t3/multi-repo" },
    }).then((result) => {
      if (result._tag === "Success") {
        setNotice(
          `${gt`Created`} ${result.value.repos.length} ${gt`worktrees on`} ${result.value.repos[0]?.branch ?? gt`the branch`}.`,
        );
      }
    });
  };

  return (
    <div className="space-y-2">
      {discover.error ? <p className="text-xs text-destructive">{discover.error}</p> : null}
      {discover.data ? (
        <ul className="space-y-1 text-xs">
          {discover.data.members.map((member) => (
            <li key={member.path} className="flex items-center gap-2">
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  member.isPrimary ? "bg-primary" : "bg-muted-foreground",
                )}
              />
              <span className="font-medium">{member.name}</span>
              {member.isPrimary ? (
                <span className="text-muted-foreground">({gt`primary`})</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {diff.error ? <p className="text-xs text-destructive">{diff.error}</p> : null}
      {diff.data ? (
        <MultiRepoDiffView diff={diff.data} onCreatePRs={() => createBranch()} />
      ) : (
        <p className="text-xs text-muted-foreground">{gt`Loading grouped diff`}...</p>
      )}
      <Button size="sm" variant="outline" onClick={createBranch}>
        {gt`Create coordinated worktrees`}
      </Button>
      {notice ? <p className="text-xs text-success-foreground">{notice}</p> : null}
    </div>
  );
}

export function WorkbenchPanel({ environmentId, threadId, projectId }: WorkbenchPanelProps) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <div className="pointer-events-auto mb-2 space-y-2 px-3">
      <button
        type="button"
        className="flex w-full items-center justify-between rounded-lg border bg-card px-3 py-2 text-left text-sm font-medium"
        onClick={() => setOpen((value) => !value)}
      >
        {gt`Workbench`}
        <span aria-hidden>{open ? "▾" : "▸"}</span>
      </button>
      {open ? (
        <>
          <Section title={gt`Proof of Work`}>
            <ProofSection environmentId={environmentId} threadId={threadId} />
          </Section>
          <Section title={gt`Agent Blame`}>
            <BlameSection environmentId={environmentId} threadId={threadId} />
          </Section>
          <Section title={gt`Time Machine`}>
            <TimeMachineSection environmentId={environmentId} threadId={threadId} />
          </Section>
          <Section title={gt`Call T3`}>
            <CallSection environmentId={environmentId} threadId={threadId} />
          </Section>
          <Section title={gt`Cloud Sessions`}>
            <CloudSection environmentId={environmentId} projectId={projectId} />
          </Section>
          <Section title={gt`Multi-Repo`}>
            <MultiRepoSection
              environmentId={environmentId}
              threadId={threadId}
              projectId={projectId}
            />
          </Section>
        </>
      ) : null}
    </div>
  );
}
