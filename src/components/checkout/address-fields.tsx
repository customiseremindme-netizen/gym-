"use client";

import type { ReactNode } from "react";
import { INDIAN_STATES } from "@/lib/validation/common";
import { pincodeStateProblem, suggestedStateForPincode } from "@/lib/validation/pincode";
import { Field, Input, Select } from "@/components/ui/field";

export type AddressForm = { full_name: string; phone: string; line1: string; line2: string; landmark: string; city: string; state: string; pincode: string };

export const EMPTY_ADDRESS: AddressForm = { full_name: "", phone: "", line1: "", line2: "", landmark: "", city: "", state: "", pincode: "" };

export type SavedAddress = Omit<AddressForm, "line2" | "landmark"> & { id: string; label: string | null; line2: string | null; landmark: string | null; is_default: boolean };

export const fromSaved = (a: SavedAddress): AddressForm => ({
  full_name: a.full_name,
  phone: a.phone,
  line1: a.line1,
  line2: a.line2 ?? "",
  landmark: a.landmark ?? "",
  city: a.city,
  state: a.state,
  pincode: a.pincode,
});

/**
 * An address in India. The PIN code comes first: it decides whether we deliver,
 * and it fills in the state.
 */
export function AddressFields({
  prefix = "",
  purpose = "shipping",
  value,
  onChange,
  errors,
  pinNote,
}: {
  /** Put before each field's name and in errors, e.g. "shipping." */
  prefix?: string;
  purpose?: "shipping" | "billing";
  value: AddressForm;
  onChange: (value: AddressForm) => void;
  errors: Record<string, string | undefined>;
  /** What we know about this PIN code (delivery area, or why not). */
  pinNote?: ReactNode;
}) {
  const set = (key: keyof AddressForm) => (e: { target: { value: string } }) => onChange({ ...value, [key]: e.target.value });
  const err = (key: string) => errors[`${prefix}${key}`];
  const field = (key: keyof AddressForm) => ({ name: `${prefix}${key}`, id: `${prefix}${key}`.replace(/\W/g, "-"), error: err(key) });
  const auto = (key: string) => `${purpose} ${key}`;
  const pinProblem = err("pincode") ?? (value.pincode.length === 6 ? pincodeStateProblem(value.pincode, value.state) : null);
  const billing = purpose === "billing";
  return (
    <div className="grid grid-cols-6 gap-x-4 gap-y-5">
      <Field label="PIN code" {...field("pincode")} error={pinProblem} hint={pinProblem ? undefined : pinNote} className="col-span-6 sm:col-span-3">
        {(c) => (
          <Input
            {...c}
            inputMode="numeric"
            autoComplete={auto("postal-code")}
            maxLength={7}
            value={value.pincode}
            onChange={(e) => {
              const pincode = e.target.value.replace(/\D/g, "").slice(0, 6);
              const state = pincode.length === 6 ? suggestedStateForPincode(pincode) : null;
              onChange({ ...value, pincode, state: state ?? value.state });
            }}
          />
        )}
      </Field>
      <Field label="State" {...field("state")} className="col-span-6 sm:col-span-3">
        {(c) => (
          <Select {...c} autoComplete={auto("address-level1")} value={value.state} onChange={set("state")}>
            <option value="">Choose a state</option>
            {INDIAN_STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={billing ? "Name on the bill" : "Full name"} {...field("full_name")} className={billing ? "col-span-6" : "col-span-6 sm:col-span-3"}>
        {(c) => <Input {...c} autoComplete={auto("name")} maxLength={120} value={value.full_name} onChange={set("full_name")} />}
      </Field>
      {billing ? null : (
        <Field label="Mobile number" {...field("phone")} hint="The delivery person calls this number" className="col-span-6 sm:col-span-3">
          {(c) => <Input {...c} type="tel" inputMode="tel" autoComplete={auto("tel-national")} maxLength={16} value={value.phone} onChange={set("phone")} />}
        </Field>
      )}
      <Field label="House or flat, building, street" {...field("line1")} className="col-span-6">
        {(c) => <Input {...c} autoComplete={auto("address-line1")} maxLength={200} value={value.line1} onChange={set("line1")} />}
      </Field>
      <Field label="Area" optional {...field("line2")} className="col-span-6 sm:col-span-3">
        {(c) => <Input {...c} autoComplete={auto("address-line2")} maxLength={200} value={value.line2} onChange={set("line2")} />}
      </Field>
      <Field label="Landmark" optional {...field("landmark")} className="col-span-6 sm:col-span-3">
        {(c) => <Input {...c} maxLength={120} value={value.landmark} onChange={set("landmark")} />}
      </Field>
      <Field label="City or town" {...field("city")} className="col-span-6 sm:col-span-3">
        {(c) => <Input {...c} autoComplete={auto("address-level2")} maxLength={80} value={value.city} onChange={set("city")} />}
      </Field>
    </div>
  );
}
