"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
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
import { FormField, Input } from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import { KeyValueList } from "@/components/ui/key-value-list";
import { StatusChip } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";

interface ProfileClientProps {
  customerId: string;
  email: string;
  initialFullName: string;
  initialAreaId: number | null;
  initialPhone: string;
  areas: AreaOption[];
  professionalState: ProfessionalState;
}

export function ProfileClient({
  customerId,
  email,
  initialFullName,
  initialAreaId,
  initialPhone,
  areas,
  professionalState,
}: ProfileClientProps) {
  const router = useRouter();
  const { refreshHeaderCounts } = useCustomerViewer();
  const { toast } = useToast();

  const initialDigits = initialPhone.replace(/\D/g, "").slice(0, 11);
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

  const [isEditing, setIsEditing] = useState(false);
  const [pin, setPin] = useState<LatLngPoint | null>(initialCoords);
  const [draftLocationLabel, setDraftLocationLabel] = useState<string | null>(
    null
  );
  const [phone, setPhone] = useState<string>(initialDigits);

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const displayName = initialFullName.trim() || "Customer";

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
    setProfileError(null);
    setIsEditing(true);
  }

  function cancelEditMode() {
    setPin(savedCoords);
    setDraftLocationLabel(null);
    setPhone(savedPhone);
    setProfileError(null);
    setIsEditing(false);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError(null);

    const cleanPhone = phone.trim()
      ? normalizePakistaniMobilePhone(phone.trim())
      : "";
    if (phone.trim() && !cleanPhone) {
      setProfileError(
        "Phone number must be an 11-digit Pakistani mobile number starting with 03 (prefixes 036, 038, and 039 are not allowed)."
      );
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

      if (cleanPhone) {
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
        setPhone(cleanPhone);
        setSavedPhone(cleanPhone);
      }

      setSavedAreaId(nextAreaId);
      setSavedCoords(pin);
      setSavedCustomLabel(nextLabel);
      toast({ title: "Profile details saved", tone: "success" });
      refreshHeaderCounts();
      router.refresh();
      setIsEditing(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not update your profile.";
      setProfileError(msg);
      toast({ title: "Could not save profile", description: msg, tone: "error" });
    } finally {
      setSavingProfile(false);
    }
  }

  const roleLabel =
    professionalState === "approved"
      ? "Customer and Professional"
      : professionalState === "pending"
        ? "Customer (Professional application pending)"
        : "Customer";

  return (
    <div className="w-full space-y-6">
      {!isEditing ? (
        <div className="space-y-6">
          {/* Full-width Profile Showcase Card */}
          <Card padding="none" className="overflow-hidden">
            <div
              aria-hidden="true"
              className="h-2 w-full bg-gradient-to-r from-[#0B5632] via-[#0F6B3E] to-[#0D7A6F]"
            />
            <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
              <div className="flex min-w-0 items-center gap-4">
                <div className="shrink-0 rounded-full ring-4 ring-[#E6F4EA]">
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
                    {email || "No email"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C5E6D0] bg-[#E7F7EE] px-3 py-1 text-xs font-semibold text-[#0F6B3E]">
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{roleLabel}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B2EBE6] bg-[#E2F7F5] px-3 py-1 text-xs font-semibold text-[#0E645E]">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{savedAreaName !== "Not set" ? savedAreaName : `${siteConfig.city}, Pakistan`}</span>
                </span>
              </div>
            </div>
          </Card>

          {/* Full-width 2-Column Display-Only Details Grid */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="space-y-5 lg:col-span-7">
              <CardHeader
                title="Personal and contact details"
                description="Your verified customer account information and saved Lahore location."
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-4">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E7F7EE] text-[#0F6B3E]"
                    aria-hidden="true"
                  >
                    <User className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      Registered name
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-[var(--text)]">
                      {displayName}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-4">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E6F4FE] text-[#0B5C8F]"
                    aria-hidden="true"
                  >
                    <Mail className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      Email address
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-[var(--text)]">
                      {email || "Not set"}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-4">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E2F7F5] text-[#0E645E]"
                    aria-hidden="true"
                  >
                    <MapPin className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      Location in Lahore
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-[var(--text)]">
                      {savedAreaName}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-4">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FEF3DB] text-[#B45309]"
                    aria-hidden="true"
                  >
                    <Phone className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      Contact phone
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold tabular-nums text-[var(--text)]">
                      {formattedSavedPhone}
                    </p>
                  </div>
                </div>
              </div>

              {savedCoords && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    Saved location on map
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
                title="Account overview and privacy"
                description="How your contact details are protected on ProLink."
              />

              <KeyValueList
                items={[
                  { label: "Account role", value: roleLabel },
                  { label: "Operating city", value: `${siteConfig.city}, Pakistan` },
                  {
                    label: "Phone visibility",
                    value: (
                      <span className="inline-flex items-center gap-1.5 text-[var(--primary)]">
                        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Shared only after accepting an offer</span>
                      </span>
                    ),
                  },
                  {
                    label: "Password protection",
                    value: (
                      <span className="inline-flex items-center gap-1.5 text-[var(--success)]">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Active</span>
                      </span>
                    ),
                  },
                ]}
              />

              <CardDivider />

              <p className="text-[13px] text-[var(--text-muted)]">
                Need to change your registered name, email address, or close your
                account? Contact{" "}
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

          {/* Bottom Edit Profile Action Bar */}
          <Card className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-base font-semibold text-[var(--text)]">
                Manage your profile settings
              </h3>
              <p className="text-sm text-[var(--text-muted)]">
                Pin your location on the map, update your contact phone number,
                or change your password.
              </p>
            </div>
            <Button
              variant="primary"
              onClick={enterEditMode}
              icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
            >
              Edit profile
            </Button>
          </Card>
        </div>
      ) : (
        <div className="dash-page-enter grid gap-6 lg:grid-cols-12 lg:items-start">
          <Card className="space-y-5 lg:col-span-7">
            <CardHeader
              title="Edit location and contact"
              description="Type your location to verify service availability or pick directly on the map."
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
                  Your location in Lahore
                </p>
                <DynamicMapPicker
                  mode="pick"
                  areas={areas}
                  value={pin}
                  onChange={setPin}
                  onLocationLabelChange={setDraftLocationLabel}
                  selectedLabel={draftLocationLabel}
                  heightClassName="h-64"
                  instructionsText="Type your location above to check if it is in our service area, click on the map, or use GPS."
                />
              </div>

              <FormField
                label="Contact phone"
                helperText="11 digits starting with 03 (for example 03001234567). Shared only after accepting an offer."
              >
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    type="tel"
                    autoComplete="tel"
                    inputMode="numeric"
                    maxLength={11}
                    pattern="03[0-57][0-9]{8}"
                    value={phone}
                    onChange={(e) =>
                      setPhone(sanitizePakistaniPhoneInput(e.target.value))
                    }
                    placeholder="03001234567"
                  />
                )}
              </FormField>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <Button type="submit" loading={savingProfile}>
                  {savingProfile ? "Saving..." : "Save changes"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={savingProfile}
                  onClick={cancelEditMode}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </Card>

          <Card className="space-y-4 lg:col-span-5">
            <CardHeader
              title="Password and account security"
              description="Update your password or return to your read-only profile."
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-[var(--text)]">
                  Password
                </p>
                <p className="text-[13px] text-[var(--text-muted)]">
                  Change the password you use to sign in to ProLink.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPasswordModalOpen(true)}
                icon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
              >
                Change password
              </Button>
            </div>

            <CardDivider />

            <p className="text-[13px] text-[var(--text-muted)]">
              To update your registered name, email address, or request account
              deletion, email{" "}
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
              icon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
            >
              Back to profile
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
