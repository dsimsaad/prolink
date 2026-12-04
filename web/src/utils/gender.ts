export type GenderValue = "male" | "female" | "prefer_not_to_say";

export const GENDER_VALUES: readonly GenderValue[] = [
  "male",
  "female",
  "prefer_not_to_say",
] as const;

export function isValidGender(value: unknown): value is GenderValue {
  return (
    value === "male" ||
    value === "female" ||
    value === "prefer_not_to_say"
  );
}

export function normalizeGender(value: unknown): GenderValue | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return isValidGender(normalized) ? normalized : null;
}

export type GenderTranslationKey =
  | "gender.male"
  | "gender.female"
  | "gender.preferNotToSay";

export function getGenderTranslationKey(
  value: GenderValue
): GenderTranslationKey {
  if (value === "male") return "gender.male";
  if (value === "female") return "gender.female";
  return "gender.preferNotToSay";
}
