import {
  CloudSession,
  CloudSessionId,
  type ProjectId,
  type CloudSessionProvider,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as FeatureStorage from "../workspace/FeatureStorage.ts";
import * as ClaudeCloudAdapter from "./adapters/ClaudeCloudAdapter.ts";

export class CloudSessionError extends Schema.TaggedError<CloudSessionError>()(
  "CloudSessionError",
  {
    reason: Schema.Literals(["unsupported", "missing", "storage", "remote"]),
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message() {
    switch (this.reason) {
      case "unsupported":
        return "This build supports Claude cloud start and follow-ups. Check live status and stop sessions on the provider website.";
      case "missing":
        return "The cloud session or project was not found.";
      case "storage":
        return "Could not read or save cloud sessions.";
      case "remote":
        return "Claude cloud request failed. Check CLI login, repository access, and cloud session availability.";
    }
  }
}
export class CloudSessionManager extends Context.Service<
  CloudSessionManager,
  {
    readonly list: () => Effect.Effect<readonly CloudSession[], CloudSessionError>;
    readonly start: (input: {
      projectId: ProjectId;
      provider: CloudSessionProvider;
      task: string;
      model?: string | undefined;
    }) => Effect.Effect<CloudSession, CloudSessionError>;
    readonly steer: (id: CloudSessionId, message: string) => Effect.Effect<void, CloudSessionError>;
    readonly forget: (id: CloudSessionId) => Effect.Effect<void, CloudSessionError>;
  }
>()("t3/cloud-sessions/CloudSessionManager") {}
const sessionsJson = Schema.fromJsonString(Schema.Array(CloudSession));
const isCloudSessionError = Schema.is(CloudSessionError);
const make = Effect.gen(function* () {
  const adapter = yield* ClaudeCloudAdapter.ClaudeCloudAdapter;
  const storage = yield* FeatureStorage.FeatureStorage;
  const projects = yield* ProjectStore.ProjectStoreV2;
  const lock = yield* Semaphore.make(1);
  const list = Effect.fn("CloudSessionManager.list")(
    function* () {
      const raw = yield* storage.read("cloud", "sessions");
      return raw === null ? [] : yield* Schema.decodeEffect(sessionsJson)(raw);
    },
    Effect.mapError((cause) => new CloudSessionError({ reason: "storage", cause })),
  );
  const save = (sessions: readonly CloudSession[]) =>
    Schema.encodeEffect(sessionsJson)(sessions).pipe(
      Effect.flatMap((raw) => storage.write("cloud", "sessions", raw)),
    );
  const start = Effect.fn("CloudSessionManager.start")(
    function* (input: {
      projectId: ProjectId;
      provider: CloudSessionProvider;
      task: string;
      model?: string | undefined;
    }) {
      if (input.provider !== "claude")
        return yield* new CloudSessionError({ reason: "unsupported" });
      const project = yield* projects.get(input.projectId);
      if (Option.isNone(project)) return yield* new CloudSessionError({ reason: "missing" });
      const remoteSessionId = yield* adapter.start(
        input.task,
        project.value.workspaceRoot,
        input.model,
      );
      const session: CloudSession = {
        id: CloudSessionId.make(remoteSessionId),
        provider: "claude",
        status: "unknown",
        remoteSessionId,
        threadId: null,
        projectId: input.projectId,
        task: input.task,
        ...(input.model ? { model: input.model } : {}),
        repoPath: project.value.workspaceRoot,
        startedAt: DateTime.formatIso(yield* DateTime.now),
      };
      yield* lock.withPermits(1)(
        Effect.gen(function* () {
          const previous = yield* list();
          yield* save([session, ...previous.filter((s) => s.id !== session.id)]);
        }),
      );
      return session;
    },
    Effect.mapError((cause) =>
      isCloudSessionError(cause) ? cause : new CloudSessionError({ reason: "remote", cause }),
    ),
  );
  const steer = Effect.fn("CloudSessionManager.steer")(
    function* (id: CloudSessionId, message: string) {
      const session = (yield* list()).find((s) => s.id === id);
      if (!session?.remoteSessionId || !session.repoPath)
        return yield* new CloudSessionError({ reason: "missing" });
      yield* adapter.steer(session.remoteSessionId, message, session.repoPath);
    },
    Effect.mapError((cause) =>
      isCloudSessionError(cause) ? cause : new CloudSessionError({ reason: "remote", cause }),
    ),
  );
  const forget = Effect.fn("CloudSessionManager.forget")(
    (id: CloudSessionId) =>
      lock.withPermits(1)(
        Effect.gen(function* () {
          yield* save((yield* list()).filter((s) => s.id !== id));
        }),
      ),
    Effect.mapError((cause) => new CloudSessionError({ reason: "storage", cause })),
  );
  return CloudSessionManager.of({ list, start, steer, forget });
});
export const layer = Layer.effect(CloudSessionManager, make);
