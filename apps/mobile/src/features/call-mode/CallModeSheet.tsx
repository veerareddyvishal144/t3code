import * as Speech from "expo-speech";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";

import type { EnvironmentId, RuntimeRequestId, ThreadId } from "@t3tools/contracts";

import { AppText as Text } from "../../components/ui/AppText";
import { cn } from "../../lib/cn";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";

interface CallModeSheetProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly onClose: () => void;
}

export function CallModeSheet({ environmentId, threadId, onClose }: CallModeSheetProps) {
  const gt = useGT();
  const query = useEnvironmentQuery(
    serverEnvironment.callSnapshot({ environmentId, input: { threadId } }),
  );
  const send = useAtomCommand(serverEnvironment.callSend);
  const respond = useAtomCommand(serverEnvironment.callRespond);
  const [draft, setDraft] = useState("");
  const [confirmingId, setConfirmingId] = useState<RuntimeRequestId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const data = query.data;
  const lastAssistant = [...(data?.messages ?? [])]
    .reverse()
    .find((message) => message.role === "assistant");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops expo-speech playback when the sheet unmounts
  useEffect(() => () => void Speech.stop(), []);

  const answer = (requestId: RuntimeRequestId, decision: "accept" | "decline") => {
    void respond({ environmentId, input: { threadId, requestId, decision } }).then((result) => {
      if (result._tag === "Success") {
        setConfirmingId(null);
        setNotice(decision === "accept" ? gt`Approved.` : gt`Declined.`);
        query.refresh();
      } else {
        setNotice(gt`Could not answer here. Open the thread to respond.`);
      }
    });
  };

  return (
    <View className="absolute inset-0 z-50 justify-end">
      <Pressable
        className="absolute inset-0 bg-black/40"
        accessibilityLabel={gt`Close call`}
        onPress={() => {
          void Speech.stop();
          onClose();
        }}
      />
      <View className="max-h-[80%] rounded-t-2xl bg-background p-4">
        <View className="mb-2 flex-row items-center justify-between">
          <Text className="text-base font-semibold">{data?.title ?? gt`Call thread`}</Text>
          <Pressable
            onPress={() => {
              void Speech.stop();
              onClose();
            }}
            className="rounded-md px-2 py-1"
          >
            <Text>{gt`End call`}</Text>
          </Pressable>
        </View>

        {query.error ? <Text className="mb-2 text-sm text-destructive">{query.error}</Text> : null}
        {notice ? <Text className="mb-2 text-sm text-muted-foreground">{notice}</Text> : null}

        {(data?.pending ?? []).map((pending) => (
          <View key={pending.id} className="mb-2 rounded-lg border p-3">
            <Text className="text-sm font-medium">
              {pending.kind === "user_input"
                ? gt`The agent is asking a question.`
                : gt`The agent is waiting for your approval.`}
            </Text>
            <View className="mt-2 flex-row gap-2">
              <Pressable
                className={cn(
                  "rounded-md px-3 py-1.5",
                  confirmingId === pending.id ? "bg-destructive" : "bg-primary",
                )}
                onPress={() => {
                  if (confirmingId === pending.id) answer(pending.id, "accept");
                  else setConfirmingId(pending.id);
                }}
              >
                <Text className="text-primary-foreground">
                  {confirmingId === pending.id ? gt`Tap again to confirm approve` : gt`Approve`}
                </Text>
              </Pressable>
              <Pressable
                className="rounded-md bg-muted px-3 py-1.5"
                onPress={() => answer(pending.id, "decline")}
              >
                <Text>{gt`Deny`}</Text>
              </Pressable>
            </View>
          </View>
        ))}

        <ScrollView className="mb-2 max-h-64">
          {(data?.messages ?? []).map((message) => (
            <View
              key={message.id}
              className={cn(
                "mb-1.5 rounded-lg p-2",
                message.role === "user" ? "bg-muted" : "bg-card",
              )}
            >
              <Text className="text-xs font-medium text-muted-foreground">
                {message.role === "user" ? gt`You` : gt`Agent`}
              </Text>
              <Text className="text-sm">{message.text}</Text>
            </View>
          ))}
          {!data ? (
            <Text className="text-sm text-muted-foreground">{gt`Loading conversation...`}</Text>
          ) : null}
        </ScrollView>

        <View className="mb-2 flex-row gap-2">
          <Pressable
            className="rounded-md bg-muted px-3 py-1.5"
            disabled={!lastAssistant}
            onPress={() => {
              if (lastAssistant)
                void Speech.speak(lastAssistant.text, { useApplicationAudioSession: true });
            }}
          >
            <Text>{gt`Speak last reply`}</Text>
          </Pressable>
          <Pressable className="rounded-md bg-muted px-3 py-1.5" onPress={() => void Speech.stop()}>
            <Text>{gt`Stop`}</Text>
          </Pressable>
        </View>

        <View className="flex-row gap-2">
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={gt`Follow-up for the agent...`}
            className="min-w-0 flex-1 rounded-md border px-2 py-2 text-sm text-foreground"
            onSubmitEditing={() => {
              const text = draft.trim();
              if (!text) return;
              setDraft("");
              void send({ environmentId, input: { threadId, text } }).then((result) => {
                if (result._tag === "Success") query.refresh();
                else setNotice(gt`Could not send. Answer any pending request first.`);
              });
            }}
          />
          <Pressable
            className="justify-center rounded-md bg-primary px-3 py-2"
            disabled={!draft.trim()}
            onPress={() => {
              const text = draft.trim();
              if (!text) return;
              setDraft("");
              void send({ environmentId, input: { threadId, text } }).then((result) => {
                if (result._tag === "Success") query.refresh();
                else setNotice(gt`Could not send. Answer any pending request first.`);
              });
            }}
          >
            <Text className="text-primary-foreground">{gt`Send`}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
