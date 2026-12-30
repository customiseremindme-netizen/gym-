"use client";

import type { PickAddress } from "@/lib/admin/pick-types";
import { INDIAN_STATES } from "@/lib/validation/common";
import { pincodeStateProblem, suggestedStateForPincode } from "@/lib/validation/pincode";
import { SelectField, TextField } from "../ui/fields";

export const EMPTY_PICK_ADDRESS: PickAddress = { full_name: "", phone: "", line1: "", line2: "", landmark: "", city: "", state: "", pincode: "" };

/** An address in India, for orders and customers in the admin. */
export function AdminAddress({
  value,
  onChange,
  errors = {},
  prefix = "",
  billing,
}: {
  value: PickAddress;
  onChange: (value: PickAddress) => void;
  errors?: Record<string, string>;
  /** Put before each field in error names, e.g. "shipping." */
  prefix?: string;
  billing?: boolean;
}) {
  const field = (key: keyof PickAddress) => ({ value: value[key], onChange: (v: string) => onChange({ ...value, [key]: v }), error: errors[`${prefix}${key}`] });
  const pinProblem = errors[`${prefix}pincode`] ?? (value.pincode.length === 6 ? pincodeStateProblem(value.pincode, value.state) : null);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <TextField label={billing ? "Name on the bill" : "Full name"} {...field("full_name")} />
      <TextField label="Mobile number" {...field("phone")} type="tel" inputMode="tel" />
      <TextField label="House, building, street" {...field("line1")} className="sm:col-span-2" />
      <TextField label="Area (optional)" {...field("line2")} />
      <TextField label="Landmark (optional)" {...field("landmark")} />
      <TextField
        label="PIN code"
        value={value.pincode}
        inputMode="numeric"
        error={pinProblem ?? undefined}
        onChange={(v) => {
          const pincode = v.replace(/\D/g, "").slice(0, 6);
          const state = pincode.length === 6 ? suggestedStateForPincode(pincode) : null;
          onChange({ ...value, pincode, state: state ?? value.state });
        }}
      />
      <TextField label="City or town" {...field("city")} />
      <SelectField label="State" {...field("state")} className="sm:col-span-2" options={[{ value: "", label: "Choose a state" }, ...INDIAN_STATES.map((s) => ({ value: s, label: s }))]} />
    </div>
  );
}
