"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Home,
  KeyRound,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ShieldCheck,
  User,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { siteConfig } from "@/config/site";
import type { AreaOption } from "@/lib/customer/types";
import {
  findNearestAreaPreview,
  type LatLngPoint,
} from "@/lib/geo/helpers";
import {
  formatAreaDisplayName,
  resolveNearestLahorePlace,
} from "@/lib/geo/lahore-places";
import {
  formatPakistaniMobilePhone,
  normalizePakistaniMobilePhone,
  sanitizePakistaniPhoneInput,
} from "@/utils/phone";
import type { ProfessionalState } from "@/utils/professional";
import { useCustomerViewer } from "@/components/shell/shell-context";
import { DynamicMapPicker } from "@/components/map/DynamicMapPicker";
import { ChangePasswordModal } from "@/components/prolink/change-password-modal";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardDivider, CardHeader } from "@/components/ui/card";
import { FormField, Input, Select } from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import { KeyValueList } from "@/components/ui/key-value-list";
import { StatusChip } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  GENDER_VALUES,
  getGenderTranslationKey,
  normalizeGender,
  type GenderValue,
} from "@/utils/gender";
import {
  getMissingCustomerFieldTranslationKey,
  getMissingCustomerProfileFields,
  isCustomerProfileComplete,
  isValidCustomerAddress,
} from "@/utils/customer-profile";
import { updateUserGender } from "@/lib/api/professional";

interface ProfileClientProps {
  customerId: string;
  email: string;
  initialFullName: string;
  initialGender: GenderValue | null;
  initialAreaId: number | null;
  initialPhone: string;
  initialAddress: string;
  areas: AreaOption[];
  professionalState: ProfessionalState;
}

export function ProfileClient({
  customerId,
  email,
  initialFullName,
  initialGender,
  initialAreaId,
  initialPhone,
  initialAddress,
  areas,
  professionalState,
}: ProfileClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setGenderState, setCustomerProfileState, refreshHeaderCounts } =
    useCustomerViewer();
  const { toast } = useToast();
  const { t, pick } = useLanguage();

  const initialDigits = initialPhone.replace(/\D/g, "").slice(0, 11);
  const initialCleanAddress = initialAddress.trim();
  const completePromptRequested = searchParams.get("complete") === "1";
  const initialMissingFields = getMissingCustomerProfileFields({
    gender: initialGender,
    phoneNumber: initialDigits,
    address: initialCleanAddress,
  });

  const initialMatchedArea =
    initialAreaId !== null
      ? areas.find((a) => a.id === initialAreaId) ?? null
      : null;
  const initialCoords: LatLngPoint | null =
    initialMatchedArea &&
    typeof initialMatchedArea.lat === "number" &&
    typeof initialMatchedArea.lng === "number"
      ? { lat: initialMatchedArea.lat, lng: initialMatchedArea.lng }
      : null;

  const [savedAreaId, setSavedAreaId] = useState<number | null>(initialAreaId);
  const [savedCoords, setSavedCoords] = useState<LatLngPoint | null>(
    initialCoords
  );
  const [savedCustomLabel, setSavedCustomLabel] = useState<string | null>(null);
  const [savedPhone, setSavedPhone] = useState<string>(initialDigits);
  const [savedGender, setSavedGender] = useState<GenderValue | null>(
    initialGender
  );
  const [savedAddress, setSavedAddress] = useState<string>(initialCleanAddress);

  const [isEditing, setIsEditing] = useState(
    () => completePromptRequested && initialMissingFields.length > 0
  );
  const [pin, setPin] = useState<LatLngPoint | null>(initialCoords);
  const [draftLocationLabel, setDraftLocationLabel] = useState<string | null>(
    null
  );
  const [phone, setPhone] = useState<string>(initialDigits);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [gender, setGender] = useState<GenderValue | "">(initialGender ?? "");
  const [genderError, setGenderError] = useState<string | null>(null);
  const [address, setAddress] = useState<string>(initialCleanAddress);
  const [addressError, setAddressError] = useState<string | null>(null);

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const displayName = initialFullName.trim() || "Customer";

  const savedMissingFields = useMemo(
    () =>
      getMissingCustomerProfileFields({
        gender: savedGender,
        phoneNumber: savedPhone,
        address: savedAddress,
      }),
    [savedGender, savedPhone, savedAddress]
  );
  const savedProfileComplete = isCustomerProfileComplete({
    gender: savedGender,
    phoneNumber: savedPhone,
    address: savedAddress,
  });
  const missingFieldsLabel = savedMissingFields
    .map((field) => t(getMissingCustomerFieldTranslationKey(field)))
    .join(", ");

  const savedAreaName = useMemo(() => {
    if (savedCustomLabel) return savedCustomLabel;
    if (savedAreaId !== null) {
      const area = areas.find((a) => a.id === savedAreaId);
      if (area) {
        return formatAreaDisplayName(area.name, area.lat, area.lng);
      }
    }
    if (savedCoords) {
      return resolveNearestLahorePlace(savedCoords.lat, savedCoords.lng);
    }
    return "Not set";
  }, [areas, savedAreaId, savedCoords, savedCustomLabel]);

  const formattedSavedPhone =
    formatPakistaniMobilePhone(savedPhone) || "Not added yet";

  function enterEditMode() {
    setPin(savedCoords);
    setDraftLocationLabel(savedAreaName === "Not set" ? null : savedAreaName);
    setPhone(savedPhone);
    setPhoneError(null);
    setGender(savedGender ?? "");
    setGenderError(null);
    setAddress(savedAddress);
    setAddressError(null);
    setProfileError(null);
    setIsEditing(true);
  }

  function cancelEditMode() {
    setPin(savedCoords);
    setDraftLocationLabel(null);
    setPhone(savedPhone);
    setPhoneError(null);
    setGender(savedGender ?? "");
    setGenderError(null);
    setAddress(savedAddress);
    setAddressError(null);
    setProfileError(null);
    setIsEditing(false);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError(null);
    setGenderError(null);
    setPhoneError(null);
    setAddressError(null);

    const validGender = normalizeGender(gender);
    if (!validGender) {
      setGenderError(t("gender.requiredError"));
      setProfileError(t("gender.requiredError"));
      return;
    }

    const cleanPhone = normalizePakistaniMobilePhone(phone.trim());
    if (!cleanPhone) {
      const msg = t("profileGate.phoneRequired");
      setPhoneError(msg);
      setProfileError(msg);
      return;
    }

    const cleanAddress = address.trim();
    if (!isValidCustomerAddress(cleanAddress)) {
      const msg = t("profileGate.addressRequired");
      setAddressError(msg);
      setProfileError(msg);
      return;
    }

    setSavingProfile(true);
    const supabase = createClient();

    try {
      let nextAreaId = savedAreaId;
      let nextLabel = savedCustomLabel;

      if (pin) {
        let snappedId: number | null = null;
        const { data: rpcId, error: snapErr } = await supabase.rpc(
          "snap_to_area",
          {
            p_lat: pin.lat,
            p_lng: pin.lng,
          }
        );
        if (!snapErr && rpcId !== null && rpcId !== undefined) {
          snappedId = Number(rpcId);
        } else {
          snappedId =
            findNearestAreaPreview(pin.lat, pin.lng, areas)?.id ?? savedAreaId;
        }
        nextAreaId = snappedId;
        nextLabel =
          draftLocationLabel?.trim() ||
          resolveNearestLahorePlace(pin.lat, pin.lng);
      } else {
        nextAreaId = null;
        nextLabel = null;
      }

      const { error: updateProfErr } = await supabase
        .from("profiles")
        .update({
          area_id: nextAreaId,
        })
        .eq("id", customerId);

      if (updateProfErr) {
        throw new Error(updateProfErr.message);
      }

      const { error: addrErr } = await supabase
        .from("profiles")
        .update({ address: cleanAddress })
        .eq("id", customerId);
      if (
        addrErr &&
        addrErr.code !== "42703" &&
        addrErr.code !== "PGRST204" &&
        !addrErr.message.includes("address")
      ) {
        throw new Error(addrErr.message);
      }

      if (professionalState !== "none") {
        await supabase
          .from("professional_profiles")
          .update({ residential_address: cleanAddress })
          .eq("profile_id", customerId);
      }

      await updateUserGender(validGender);
      setSavedGender(validGender);
      setGenderState(validGender);

      const { error: phoneErr } = await supabase
        .from("contact_details")
        .upsert(
          {
            profile_id: customerId,
            phone: cleanPhone,
          },
          { onConflict: "profile_id" }
        );

      if (phoneErr) {
        throw new Error(phoneErr.message);
      }

      await supabase.auth.updateUser({
        data: {
          gender: validGender,
          phone: cleanPhone,
          address: cleanAddress,
        },
      });

      setPhone(cleanPhone);
      setSavedPhone(cleanPhone);
      setAddress(cleanAddress);
      setSavedAddress(cleanAddress);
      setCustomerProfileState({
        gender: validGender,
        phoneNumber: cleanPhone,
        address: cleanAddress,
      });

      setSavedAreaId(nextAreaId);
      setSavedCoords(pin);
      setSavedCustomLabel(nextLabel);
      toast({
        title: pick("Profile details saved", "پروفائل کی تفصیلات محفوظ ہو گئیں"),
        tone: "success",
      });
      refreshHeaderCounts();
      if (completePromptRequested) {
        router.replace("/dashboard/profile");
      }
      router.refresh();
      setIsEditing(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not update your profile.";
      setProfileError(msg);
      toast({
        title: pick("Could not save profile", "پروفائل محفوظ نہیں ہو سکی"),
        description: msg,
        tone: "error",
      });
    } finally {
      setSavingProfile(false);
    }
  }

  const roleLabel =
    professionalState === "approved"
      ? pick("Customer and Professional", "صارف اور پروفیشنل")
      : professionalState === "pending"
        ? pick(
            "Customer (Professional application pending)",
            "صارف (پروفیشنل درخواست زیرِ التواء)"
          )
        : pick("Customer", "صارف");

  return (
    <div className="w-full space-y-6">
      {!savedProfileComplete && (
        <InlineAlert
          tone="warning"
          title={t("profileGate.bannerTitle")}
          action={
            !isEditing ? (
              <Button size="sm" variant="primary" onClick={enterEditMode}>
                {t("profileGate.cta")}
              </Button>
            ) : undefined
          }
        >
          {t("profileGate.completePrompt").replace(
            "{fields}",
            missingFieldsLabel
          )}
        </InlineAlert>
      )}

      {!isEditing ? (
        <div className="space-y-6">
          <Card padding="none" className="overflow-hidden">
            <div
              aria-hidden="true"
              className="h-2 w-full bg-[var(--brand)]"
            />
            <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
              <div className="flex min-w-0 items-center gap-4">
                <div className="shrink-0 rounded-full ring-4 ring-[var(--brand-soft)]">
                  <Avatar name={displayName} size="lg" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-xl font-semibold text-[var(--text)]">
                      {displayName}
                    </h2>
                    <StatusChip status="active" />
                  </div>
                  <p className="truncate text-sm text-[var(--text-muted)]">
                    {email || pick("No email", "ای میل موجود نہیں")}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-3 py-1 text-xs font-semibold text-[var(--brand)]">
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{roleLabel}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-3 py-1 text-xs font-semibold text-[var(--brand-deep)]">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {savedAreaName !== "Not set"
                      ? savedAreaName
                      : pick(`${siteConfig.city}, Pakistan`, "لاہور، پاکستان")}
                  </span>
                </span>
              </div>
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="space-y-5 lg:col-span-7">
              <CardHeader
                title={pick("Personal and contact details", "ذاتی اور رابطے کی تفصیلات")}
                description={pick(
                  "Your verified customer account information and saved Lahore location.",
                  "آپ کے اکاؤنٹ کی تفصیلات اور لاہور میں محفوظ کردہ مقام۔"
                )}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-4">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]"
                    aria-hidden="true"
                  >
                    <User className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      {pick("Registered name", "رجسٹرڈ نام")}
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-[var(--text)]">
                      {displayName}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-4">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--tile-sky-bg)] text-[var(--tile-sky-fg)]"
                    aria-hidden="true"
                  >
                    <Mail className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      {t("auth.emailAddress")}
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-[var(--text)]">
                      {email || pick("Not set", "مقرر نہیں")}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-4">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-deep)]"
                    aria-hidden="true"
                  >
                    <MapPin className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      {pick("Location in Lahore", "لاہور میں مقام")}
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-[var(--text)]">
                      {savedAreaName === "Not set"
                        ? pick("Not set", "مقرر نہیں")
                        : savedAreaName}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-4">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    aria-hidden="true"
                  >
                    <Phone className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      {pick("Contact phone", "رابطہ نمبر")}
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold tabular-nums text-[var(--text)]">
                      {formattedSavedPhone === "Not added yet"
                        ? pick("Not added yet", "ابھی شامل نہیں")
                        : formattedSavedPhone}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-4">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-deep)]"
                    aria-hidden="true"
                  >
                    <User className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      {t("gender.label")}
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-[var(--text)]">
                      {savedGender
                        ? t(getGenderTranslationKey(savedGender))
                        : t("gender.notSet")}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-4">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]"
                    aria-hidden="true"
                  >
                    <Home className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      {t("profileGate.addressLabel")}
                    </p>
                    <p className="mt-0.5 break-words text-sm font-semibold text-[var(--text)]">
                      {savedAddress || pick("Not set", "مقرر نہیں")}
                    </p>
                  </div>
                </div>
              </div>

              {savedCoords && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {pick("Saved location on map", "نقشے پر محفوظ مقام")}
                  </p>
                  <DynamicMapPicker
                    mode="view"
                    areas={areas}
                    approximateCircle={{
                      lat: savedCoords.lat,
                      lng: savedCoords.lng,
                      label: savedAreaName,
                    }}
                    heightClassName="h-44"
                  />
                </div>
              )}
            </Card>

            <Card className="space-y-4 lg:col-span-5">
              <CardHeader
                title={pick("Account overview and privacy", "اکاؤنٹ اور پرائیویسی")}
                description={pick(
                  "How your contact details are protected on ProLink.",
                  "ProLink پر آپ کے رابطے کی تفصیلات کیسے محفوظ رہتی ہیں۔"
                )}
              />

              <KeyValueList
                items={[
                  { label: pick("Account role", "اکاؤنٹ کی نوعیت"), value: roleLabel },
                  {
                    label: pick("Operating city", "فعال شہر"),
                    value: pick(`${siteConfig.city}, Pakistan`, "لاہور، پاکستان"),
                  },
                  {
                    label: pick("Phone visibility", "فون نمبر کی پرائیویسی"),
                    value: (
                      <span className="inline-flex items-center gap-1.5 text-[var(--primary)]">
                        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          {pick(
                            "Shared only after accepting an offer",
                            "صرف پیشکش منظور کرنے کے بعد شیئر ہوتا ہے"
                          )}
                        </span>
                      </span>
                    ),
                  },
                  {
                    label: pick("Password protection", "پاس ورڈ تحفظ"),
                    value: (
                      <span className="inline-flex items-center gap-1.5 text-[var(--success)]">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{t("status.active")}</span>
                      </span>
                    ),
                  },
                ]}
              />

              <CardDivider />

              <p className="text-[13px] text-[var(--text-muted)]">
                {pick(
                  "Need to change your registered name, email address, or close your account? Contact",
                  "رجسٹرڈ نام یا ای میل تبدیل کرنے یا اکاؤنٹ بند کرنے کے لیے رابطہ کریں:"
                )}{" "}
                <a
                  href={`mailto:${siteConfig.supportEmail}`}
                  className="font-medium text-[var(--primary)] hover:underline"
                >
                  {siteConfig.supportEmail}
                </a>
                .
              </p>
            </Card>
          </div>

          <Card className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[var(--text)]">
                {pick("Manage your profile settings", "اپنے پروفائل کی سیٹنگز تبدیل کریں")}
              </h3>
            </div>
            <Button
              variant="primary"
              onClick={enterEditMode}
              icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
            >
              {pick("Edit profile", "پروفائل میں ترمیم کریں")}
            </Button>
          </Card>
        </div>
      ) : (
        <div className="dash-page-enter grid gap-6 lg:grid-cols-12 lg:items-start">
          <Card className="space-y-5 lg:col-span-7">
            <CardHeader
              title={pick("Edit location and contact", "مقام اور رابطہ اپڈیٹ کریں")}
            />

            {profileError && (
              <InlineAlert tone="danger">{profileError}</InlineAlert>
            )}

            <form
              onSubmit={(e) => void handleSaveProfile(e)}
              className="space-y-5"
            >
              <div className="space-y-2">
                <p className="text-sm font-medium text-[var(--text)]">
                  {pick("Your location in Lahore", "لاہور میں آپ کا مقام")}
                </p>
                <DynamicMapPicker
                  mode="pick"
                  areas={areas}
                  value={pin}
                  onChange={setPin}
                  onLocationLabelChange={setDraftLocationLabel}
                  selectedLabel={draftLocationLabel}
                  heightClassName="h-64"
                  instructionsText={pick(
                    "Type your location above to check if it is in our service area, click on the map, or use GPS.",
                    "اپنا علاقہ تلاش کریں، نقشے پر کلک کریں یا جی پی ایس استعمال کریں۔"
                  )}
                />
              </div>

              <FormField
                label={t("gender.label")}
                required
                error={genderError ?? undefined}
                helperText={t("gender.helperShared")}
              >
                {({ id, describedBy }) => (
                  <Select
                    id={id}
                    aria-describedby={describedBy}
                    required
                    value={gender}
                    onChange={(e) => {
                      setGender(e.target.value as GenderValue | "");
                      if (genderError) setGenderError(null);
                    }}
                  >
                    <option value="">{t("gender.placeholder")}</option>
                    {GENDER_VALUES.map((val) => (
                      <option key={val} value={val}>
                        {t(getGenderTranslationKey(val))}
                      </option>
                    ))}
                  </Select>
                )}
              </FormField>

              <FormField
                label={pick("Contact phone", "رابطہ نمبر")}
                required
                error={phoneError ?? undefined}
                helperText={pick(
                  "11 digits starting with 03 (for example 03001234567). Shared only after accepting an offer.",
                  "03 سے شروع ہونے والا 11 ہندسوں کا نمبر (مثلاً 03001234567)۔ صرف پیشکش منظور کرنے کے بعد شیئر ہوتا ہے۔"
                )}
              >
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    type="tel"
                    autoComplete="tel"
                    inputMode="numeric"
                    required
                    maxLength={11}
                    pattern="03[0-57][0-9]{8}"
                    value={phone}
                    onChange={(e) => {
                      setPhone(sanitizePakistaniPhoneInput(e.target.value));
                      if (phoneError) setPhoneError(null);
                    }}
                    placeholder="03001234567"
                  />
                )}
              </FormField>

              <FormField
                label={t("profileGate.addressLabel")}
                required
                error={addressError ?? undefined}
                helperText={t("profileGate.addressHelper")}
              >
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    type="text"
                    autoComplete="street-address"
                    required
                    maxLength={500}
                    value={address}
                    onChange={(e) => {
                      setAddress(e.target.value);
                      if (addressError) setAddressError(null);
                    }}
                    placeholder={t("profileGate.addressPlaceholder")}
                  />
                )}
              </FormField>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <Button type="submit" loading={savingProfile}>
                  {savingProfile ? t("common.saving") : t("common.saveChanges")}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={savingProfile}
                  onClick={cancelEditMode}
                >
                  {t("common.cancel")}
                </Button>
              </div>
            </form>
          </Card>

          <Card className="space-y-4 lg:col-span-5">
            <CardHeader
              title={pick("Password and account security", "پاس ورڈ اور اکاؤنٹ سیکیورٹی")}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-[var(--text)]">
                  {t("auth.password")}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPasswordModalOpen(true)}
                icon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
              >
                {t("customer.profile.changePassword")}
              </Button>
            </div>

            <CardDivider />

            <p className="text-[13px] text-[var(--text-muted)]">
              {pick(
                "To update your registered name, email address, or request account deletion, email",
                "رجسٹرڈ نام، ای میل اپڈیٹ کرنے یا اکاؤنٹ حذف کروانے کے لیے ای میل کریں:"
              )}{" "}
              <a
                href={`mailto:${siteConfig.supportEmail}`}
                className="font-medium text-[var(--primary)] hover:underline"
              >
                {siteConfig.supportEmail}
              </a>
              .
            </p>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={cancelEditMode}
              icon={<ArrowLeft className="rtl-flip h-4 w-4" aria-hidden="true" />}
            >
              {pick("Back to profile", "پروفائل پر واپس جائیں")}
            </Button>
          </Card>
        </div>
      )}

      <ChangePasswordModal
        isOpen={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
        userEmail={email}
      />
    </div>
  );
}
