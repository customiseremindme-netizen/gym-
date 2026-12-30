"use client";

import { saveEnquiryAction } from "@/app/admin/_actions/customers";
import { B2B_STATUSES, type B2bStatus } from "@/lib/b2b/options";
import { SelectField, TextareaField } from "../ui/fields";
import { SaveBar, useAdminForm } from "../ui/form";

/** How far talks with a wholesale customer are, and notes about them. */
export function EnquiryForm({ id, status, notes }: { id: string; status: B2bStatus; notes: string }) {
  const form = useAdminForm({ initial: { status, admin_notes: notes }, save: (values) => saveEnquiryAction(id, values) });
  return (
    <div className="grid gap-3">
      <SaveBar form={form} />
      <SelectField label="Where you are" className="sm:max-w-60" {...form.field("status")} onChange={(next) => form.set({ status: next as B2bStatus })} options={[...B2B_STATUSES]} />
      <TextareaField label="Notes for your team" {...form.field("admin_notes")} rows={4} maxLength={4000} placeholder="Prices you offered, when to call again…" />
    </div>
  );
}
