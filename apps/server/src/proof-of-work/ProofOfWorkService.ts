import {
  VerifyBundle,
  VerifyBundleId,
  type ThreadId,
  type VerifyPlan,
  type VerifyStepEvidence,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as HostProcess from "@t3tools/shared/HostProcess";
// oxlint-disable effecttsgo/node-builtin-import -- fingerprint hashing is a synchronous helper while streaming files in
import * as NodeCrypto from "node:crypto";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as ProcessRunner from "../processRunner.ts";
import * as T3ProjectFileLoader from "../project/T3ProjectFileLoader.ts";
import * as FeatureStorage from "../workspace/FeatureStorage.ts";

export class ProofOfWorkExecutionError extends Schema.TaggedError<ProofOfWorkExecutionError>()(
  "ProofOfWorkExecutionError",
  {
    reason: Schema.Literals(["workspace", "plan", "busy", "execution"]),
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message() {
    switch (this.reason) {
      case "workspace":
        return "Select a thread with a project and at least one turn.";
      case "plan":
        return "Add verify.steps to this workspace's t3.json before verifying.";
      case "busy":
        return "Verification is already running for this thread.";
      case "execution":
        return "Verification could not finish. Check the workspace and commands.";
    }
  }
}

export class ProofOfWorkService extends Context.Service<
  ProofOfWorkService,
  {
    readonly inspect: (
      threadId: ThreadId,
    ) => Effect.Effect<
      { plan: VerifyPlan | null; bundle: VerifyBundle | null },
      ProofOfWorkExecutionError
    >;
    readonly verify: (threadId: ThreadId) => Effect.Effect<VerifyBundle, ProofOfWorkExecutionError>;
  }
>()("t3/proof-of-work/ProofOfWorkService") {}

const bundleJson = Schema.fromJsonString(VerifyBundle);
const make = Effect.gen(function* () {
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const projects = yield* ProjectStore.ProjectStoreV2;
  const runner = yield* ProcessRunner.ProcessRunner;
  const loader = yield* T3ProjectFileLoader.T3ProjectFileLoader;
  const storage = yield* FeatureStorage.FeatureStorage;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const random = yield* SecureRandom.SecureRandom;
  const platform = yield* HostProcess.Platform;
  const running = new Set<ThreadId>();
  const isExecutionError = Schema.is(ProofOfWorkExecutionError);
  const failure = (cause: unknown) =>
    isExecutionError(cause) ? cause : new ProofOfWorkExecutionError({ reason: "execution", cause });
  const workspace = Effect.fn("ProofOfWork.workspace")(function* (threadId: ThreadId) {
    const thread = yield* projections.getThread(threadId);
    const project = yield* projects.get(thread.projectId);
    if (Option.isNone(project))
      return yield* new ProofOfWorkExecutionError({ reason: "workspace" });
    return thread.worktreePath ?? project.value.workspaceRoot;
  });
  const git = Effect.fn("ProofOfWork.git")(function* (cwd: string, args: readonly string[]) {
    const out = yield* runner.run({ command: "git", args, cwd, maxOutputBytes: 50 * 1024 * 1024 });
    if (out.code !== 0) return yield* new ProofOfWorkExecutionError({ reason: "execution" });
    return out.stdout;
  });
  const fingerprint = Effect.fn("ProofOfWork.fingerprint")(function* (cwd: string) {
    const commitHash = (yield* git(cwd, ["rev-parse", "HEAD"])).trim();
    const treeHash = (yield* git(cwd, ["rev-parse", "HEAD^{tree}"])).trim();
    const hash = NodeCrypto.createHash("sha256").update(commitHash);
    hash.update(yield* git(cwd, ["diff", "--binary", "HEAD", "--"]));
    const untracked = (yield* git(cwd, ["ls-files", "--others", "--exclude-standard", "-z"]))
      .split("\0")
      .filter(Boolean)
      .sort();
    let size = 0;
    for (const file of untracked) {
      const location = path.join(cwd, file);
      const stat = yield* fs.stat(location);
      size += Number(stat.size);
      if (size > 50 * 1024 * 1024)
        return yield* new ProofOfWorkExecutionError({ reason: "execution" });
      hash
        .update(file)
        .update("\0")
        .update(yield* fs.readFile(location))
        .update("\0");
    }
    return { commitHash, treeHash, diffHash: hash.digest("hex") };
  });
  const planFor = Effect.fn("ProofOfWork.plan")(function* (cwd: string) {
    const config = yield* loader.load(cwd);
    return Option.isSome(config) ? (config.value.verify ?? null) : null;
  });
  const inspect = Effect.fn("ProofOfWork.inspect")(function* (threadId: ThreadId) {
    const cwd = yield* workspace(threadId);
    const plan = yield* planFor(cwd);
    const raw = yield* storage.read("verification", threadId);
    if (raw === null) return { plan, bundle: null };
    const bundle = yield* Schema.decodeEffect(bundleJson)(raw);
    const current = yield* fingerprint(cwd);
    return {
      plan,
      bundle:
        current.diffHash === bundle.diffHash ? bundle : { ...bundle, status: "stale" as const },
    };
  }, Effect.mapError(failure));
  const verify = Effect.fn("ProofOfWork.verify")(function* (threadId: ThreadId) {
    if (running.has(threadId)) return yield* new ProofOfWorkExecutionError({ reason: "busy" });
    running.add(threadId);
    return yield* Effect.gen(function* () {
      const cwd = yield* workspace(threadId);
      const plan = yield* planFor(cwd);
      if (!plan || !plan.steps.length)
        return yield* new ProofOfWorkExecutionError({ reason: "plan" });
      const records = yield* projections.getThreadRecords(threadId, ["runs"], {
        includeLatestRun: true,
      });
      const run = records.runs.at(-1);
      if (!run) return yield* new ProofOfWorkExecutionError({ reason: "workspace" });
      const before = yield* fingerprint(cwd);
      const start = yield* DateTime.now;
      const steps: VerifyStepEvidence[] = [];
      for (const step of plan.steps) {
        const stepStart = yield* DateTime.now;
        const result = yield* runner.run({
          command: platform === "win32" ? "cmd.exe" : "/bin/sh",
          args: platform === "win32" ? ["/d", "/s", "/c", step.command] : ["-c", step.command],
          shell: true,
          cwd,
          timeout: step.timeoutMs ?? 120_000,
          maxOutputBytes: 25 * 1024,
          outputMode: "truncate",
          timeoutBehavior: "timedOutResult",
        });
        const end = yield* DateTime.now;
        steps.push({
          stepName: step.name,
          command: step.command,
          exitCode: result.code ?? -1,
          log: result.timedOut
            ? "Command timed out."
            : [result.stdout, result.stderr].filter(Boolean).join("\n") || "(no output)",
          logTruncated: result.stdoutTruncated || result.stderrTruncated,
          durationMs: DateTime.toEpochMillis(end) - DateTime.toEpochMillis(stepStart),
          screenshots: [],
        });
      }
      const after = yield* fingerprint(cwd);
      const end = yield* DateTime.now;
      const bundle: VerifyBundle = {
        id: VerifyBundleId.make(yield* random.uuidV4()),
        threadId,
        runId: run.id,
        ...before,
        steps,
        status:
          before.diffHash !== after.diffHash
            ? "stale"
            : steps.some((step, i) => step.exitCode !== 0 && plan.steps[i]?.required !== false)
              ? "failed"
              : "verified",
        startedAt: DateTime.formatIso(start),
        completedAt: DateTime.formatIso(end),
        totalDurationMs: DateTime.toEpochMillis(end) - DateTime.toEpochMillis(start),
      };
      yield* storage.write(
        "verification",
        threadId,
        yield* Schema.encodeEffect(bundleJson)(bundle),
      );
      return bundle;
    }).pipe(Effect.ensuring(Effect.sync(() => running.delete(threadId))));
  }, Effect.mapError(failure));
  return ProofOfWorkService.of({ inspect, verify });
});
export const layer = Layer.effect(ProofOfWorkService, make);
