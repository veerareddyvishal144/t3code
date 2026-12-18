import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as ProcessRunner from "../../processRunner.ts";

export class ClaudeCloudError extends Schema.TaggedError<ClaudeCloudError>()("ClaudeCloudError", {
  operation: Schema.Literals(["start", "steer", "parse"]),
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message() {
    return `Claude cloud ${this.operation} failed. Check Claude CLI installation, subscription login, and repository access.`;
  }
}

function parseCloudSessionId(output: string): string | null {
  return output.match(/\b(?:session_|cse_)[a-zA-Z0-9_-]+\b/)?.[0] ?? null;
}
export class ClaudeCloudAdapter extends Context.Service<
  ClaudeCloudAdapter,
  {
    readonly start: (
      task: string,
      cwd: string,
      model?: string,
    ) => Effect.Effect<string, ClaudeCloudError>;
    readonly steer: (
      sessionId: string,
      message: string,
      cwd: string,
    ) => Effect.Effect<void, ClaudeCloudError>;
  }
>()("t3/cloud-sessions/adapters/ClaudeCloudAdapter") {}

const isClaudeCloudError = Schema.is(ClaudeCloudError);
const decodeSteerOk = Schema.decodeEffect(
  Schema.fromJsonString(Schema.Struct({ ok: Schema.Boolean })),
);

const make = Effect.gen(function* () {
  const runner = yield* ProcessRunner.ProcessRunner;
  const start = Effect.fn("ClaudeCloudAdapter.start")(
    function* (task: string, cwd: string, model?: string) {
      const result = yield* runner.run({
        command: "claude",
        args: ["--cloud", task, ...(model ? ["--model", model] : [])],
        cwd,
        timeout: "2 minutes",
        maxOutputBytes: 64 * 1024,
      });
      if (result.code !== 0) return yield* new ClaudeCloudError({ operation: "start" });
      const id = parseCloudSessionId(result.stdout);
      if (!id) return yield* new ClaudeCloudError({ operation: "parse" });
      return id;
    },
    Effect.mapError((cause) =>
      isClaudeCloudError(cause) ? cause : new ClaudeCloudError({ operation: "start", cause }),
    ),
  );
  const steer = Effect.fn("ClaudeCloudAdapter.steer")(
    function* (sessionId: string, message: string, cwd: string) {
      if (!/^(session_|cse_)[a-zA-Z0-9_-]+$/.test(sessionId))
        return yield* new ClaudeCloudError({ operation: "parse" });
      const result = yield* runner.run({
        command: "claude",
        args: ["-p", "--cloud", sessionId, "--output-format", "json"],
        stdin: message,
        cwd,
        timeout: "1 minute",
        maxOutputBytes: 64 * 1024,
      });
      if (result.code !== 0) return yield* new ClaudeCloudError({ operation: "steer" });
      const response = yield* decodeSteerOk(result.stdout);
      if (!response.ok) return yield* new ClaudeCloudError({ operation: "steer" });
    },
    Effect.mapError((cause) =>
      isClaudeCloudError(cause) ? cause : new ClaudeCloudError({ operation: "steer", cause }),
    ),
  );
  return ClaudeCloudAdapter.of({ start, steer });
});
export const layer = Layer.effect(ClaudeCloudAdapter, make);
