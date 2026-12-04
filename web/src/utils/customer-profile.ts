import { normalizeGender, type GenderValue } from "@/utils/gender";
import type { TranslationKey } from "@/lib/i18n/en";

export type MissingCustomerProfileField = "gender" | "phoneNumber" | "address";

export interface CustomerCompletenessProfile {
  gender: GenderValue | string | null | undefined;
  phoneNumber: string | null | undefined;
  address: string | null | undefined;
}

const INVALID_PLACEHOLDERS = new Set([
  "none",
  "null",
  "undefined",
  "n/a",
  "na",
  "not set",
  "not specified",
  "not added yet",
  "other",
  "unknown",
  "-",
  "—",
]);

function isPlaceholderValue(raw: string): boolean {
  return INVALID_PLACEHOLDERS.has(raw.trim().toLowerCase());
}

export function isValidCustomerPhone(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || isPlaceholderValue(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

export function isValidCustomerAddress(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length < 3 || isPlaceholderValue(trimmed)) return false;
  return true;
}

/**
 * Returns the exact list of missing required customer profile fields.
 * Never defaults to complete when profile is null/undefined/loading.
 */
export function getMissingCustomerProfileFields(
  profile: CustomerCompletenessProfile | null | undefined
): MissingCustomerProfileField[] {
  if (!profile) {
    return ["gender", "phoneNumber", "address"];
  }

  const missing: MissingCustomerProfileField[] = [];

  if (!normalizeGender(profile.gender)) {
    missing.push("gender");
  }
  if (!isValidCustomerPhone(profile.phoneNumber)) {
    missing.push("phoneNumber");
  }
  if (!isValidCustomerAddress(profile.address)) {
    missing.push("address");
  }

  return missing;
}

/**
 * Shared strict gate: returns true ONLY when the profile is loaded AND
 * gender, phoneNumber, and address are all explicitly and validly set.
 */
export function isCustomerProfileComplete(
  profile: CustomerCompletenessProfile | null | undefined
): boolean {
  if (!profile) return false;
  return getMissingCustomerProfileFields(profile).length === 0;
}

export function getMissingCustomerFieldTranslationKey(
  field: MissingCustomerProfileField
): TranslationKey {
  if (field === "gender") return "profileGate.field.gender";
  if (field === "phoneNumber") return "profileGate.field.phoneNumber";
  return "profileGate.field.address";
}
