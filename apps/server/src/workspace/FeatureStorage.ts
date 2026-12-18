import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as ServerConfig from "../config.ts";

export class FeatureStorageError extends Schema.TaggedError<FeatureStorageError>()(
  "FeatureStorageError",
  {
    operation: Schema.String,
    cause: Schema.Defect(),
  },
) {
  override get message() {
    return `Could not ${this.operation} workspace feature data.`;
  }
}

export class FeatureStorage extends Context.Service<
  FeatureStorage,
  {
    readonly read: (area: string, key: string) => Effect.Effect<string | null, FeatureStorageError>;
    readonly write: (
      area: string,
      key: string,
      value: string,
    ) => Effect.Effect<void, FeatureStorageError>;
  }
>()("t3/workspace/FeatureStorage") {}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* ServerConfig.ServerConfig;
  const location = (area: string, key: string) =>
    path.join(
      config.stateDir,
      "workspace-features",
      encodeURIComponent(area),
      `${encodeURIComponent(key)}.json`,
    );
  const read = Effect.fn("FeatureStorage.read")(
    function* (area: string, key: string) {
      return yield* fs.readFileString(location(area, key)).pipe(
        Effect.catchTags({
          PlatformError: (error) =>
            error.reason._tag === "NotFound" ? Effect.succeed(null) : Effect.fail(error),
        }),
      );
    },
    Effect.mapError((cause) => new FeatureStorageError({ operation: "read", cause })),
  );
  const write = Effect.fn("FeatureStorage.write")(
    function* (area: string, key: string, value: string) {
      const file = location(area, key);
      yield* fs.makeDirectory(path.dirname(file), { recursive: true });
      yield* Effect.scoped(
        Effect.gen(function* () {
          const temp = yield* fs.makeTempFileScoped({ directory: path.dirname(file) });
          yield* fs.writeFileString(temp, value);
          yield* fs.rename(temp, file);
        }),
      );
    },
    Effect.mapError((cause) => new FeatureStorageError({ operation: "save", cause })),
  );
  return FeatureStorage.of({ read, write });
});
export const layer = Layer.effect(FeatureStorage, make);
