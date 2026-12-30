"use client";

import { saveCustomerNotesAction } from "@/app/admin/_actions/customers";
import { TagField, TextareaField } from "../ui/fields";
import { SaveBar, useAdminForm } from "../ui/form";

/** Note for the team and tags of a customer, saved with the bar at the top. */
export function CustomerNotes({ email, note, tags, knownTags }: { email: string; note: string; tags: string[]; knownTags: string[] }) {
  const form = useAdminForm({ initial: { note, tags }, save: (values) => saveCustomerNotesAction(email, values) });
  return (
    <div className="grid gap-3">
      <SaveBar form={form} />
      <TextareaField label="Note for your team" {...form.field("note")} rows={3} maxLength={3000} hint="Customers never see this." />
      <TagField label="Tags" {...form.field("tags")} suggestions={knownTags} max={30} />
    </div>
  );
}
