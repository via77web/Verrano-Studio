"use client";
import { useActionState } from "react";
import { Button, Field, Input, Notice } from "@/components/ui/primitives";
import { saveSettings, type SettingsState } from "./actions";

export function SettingsForm({ displayName, workspaceName }: { displayName: string; workspaceName: string }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSettings, {});
  return (
    <form action={action} className="flex flex-col gap-4 max-w-md">
      {state.ok && <Notice tone="ok">{state.ok}</Notice>}
      {state.error && <Notice tone="err">{state.error}</Notice>}
      <Field label="Your name"><Input name="displayName" defaultValue={displayName} required maxLength={80} /></Field>
      <Field label="Workspace name"><Input name="workspaceName" defaultValue={workspaceName} required maxLength={120} /></Field>
      <div><Button type="submit" loading={pending}>Save</Button></div>
    </form>
  );
}
