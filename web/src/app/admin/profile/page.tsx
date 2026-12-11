"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Calendar,
  KeyRound,
  LogOut,
  Mail,
  Pencil,
  Phone,
  ShieldCheck,
  User,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { useAdminViewer } from "@/components/shell/shell-context";
import {
  formatPakistaniMobilePhone,
  normalizePakistaniMobilePhone,
  sanitizePakistaniPhoneInput,
} from "@/utils/phone";
import { ChangePasswordModal } from "@/components/prolink/change-password-modal";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardDivider, CardHeader } from "@/components/ui/card";
import { FormField, Input } from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import { KeyValueList } from "@/components/ui/key-value-list";
import { StatusChip } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { clearClientAuthStorage } from "@/lib/preferences/cookies";
import { clearOAuthDestination } from "@/utils/oauth-navigation";

export default function AdminProfilePage() {
  const { adminId, adminName, adminEmail, refreshProfile } = useAdminViewer();
  const { toast } = useToast();
  const { t } = useLanguage();

  const [fullName, setFullName] = useState(adminName);
  const [phone, setPhone] = useState("");
  const [joinedAt, setJoinedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [isEditing, setIsEditing] = useState(false);
  const [formPhone, setFormPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!adminId) return;
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const [profRes, contactRes, authRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("full_name, created_at")
          .eq("id", adminId)
          .maybeSingle(),
        supabase
          .from("contact_details")
          .select("phone")
          .eq("profile_id", adminId)
          .maybeSingle(),
        supabase.auth.getUser(),
      ]);

      const loadedName = profRes.data?.full_name || adminName;
      const loadedPhone = contactRes.data?.phone || "";

      setFullName(loadedName);
      setPhone(loadedPhone);
      setJoinedAt(
        profRes.data?.created_at ?? authRes.data.user?.created_at ?? null
      );
      setFormPhone(loadedPhone.replace(/\D/g, "").slice(0, 11));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load profile details."
      );
    } finally {
      setLoading(false);
    }
  }, [adminId, adminName]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadProfile();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadProfile]);

  function handleSignOut() {
    clearOAuthDestination();
    clearClientAuthStorage();
    window.location.replace("/auth/sign-out");
  }

  function enterEditMode() {
    setFormPhone(phone.replace(/\D/g, "").slice(0, 11));
    setError(null);
    setIsEditing(true);
  }

  function cancelEditMode() {
    setFormPhone(phone.replace(/\D/g, "").slice(0, 11));
    setError(null);
    setIsEditing(false);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    const normalizedPhone = normalizePakistaniMobilePhone(formPhone);
    if (!normalizedPhone) {
      setError(
        "Enter a valid 11-digit Pakistani mobile number (e.g. 03001234567). Prefixes 036, 038, and 039 are not allowed."
      );
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const supabase = createClient();
      const { error: upsertPhoneErr } = await supabase
        .from("contact_details")
        .upsert(
          { profile_id: adminId, phone: normalizedPhone },
          { onConflict: "profile_id" }
        );
      if (upsertPhoneErr) {
        throw new Error(upsertPhoneErr.message);
      }

      setPhone(normalizedPhone);
      setFormPhone(normalizedPhone);
      toast({ title: "Profile updated", tone: "success" });
      refreshProfile?.();
      setIsEditing(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to save profile changes.";
      setError(msg);
      toast({
        title: "Could not save profile",
        description: msg,
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  const formattedPhone = formatPakistaniMobilePhone(phone) || "Not added yet";
  const formattedJoined = joinedAt
    ? new Date(joinedAt).toLocaleDateString()
    : "Date unavailable";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile"
        titleKey="admin.profile.title"
      />

      {error && <InlineAlert tone="danger">{error}</InlineAlert>}

      {!isEditing ? (
        <div className="space-y-6">
          {/* Full-width Identity Showcase Card */}
          <Card padding="none" className="overflow-hidden">
            <div
              aria-hidden="true"
              className="h-2 w-full bg-[var(--brand)]"
            />
            <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
              <div className="flex min-w-0 items-center gap-4">
                <div className="shrink-0 rounded-full ring-4 ring-[var(--brand-soft)]">
                  <Avatar name={fullName} size="lg" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-xl font-semibold text-[var(--text)]">
                      {loading ? "Loading..." : fullName}
                    </h2>
                    <StatusChip status="admin" label="Administrator" />
                  </div>
                  <p className="truncate text-sm text-[var(--text-muted)]">
                    {adminEmail || "No email"}
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-3 py-1 text-xs font-semibold text-[var(--brand)]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Platform Operations</span>
              </span>
            </div>
          </Card>

          {/* Full-width 2-Column Display-Only Details Grid */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="space-y-5 lg:col-span-7">
              <CardHeader title="Administrator details" />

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
                      Full name
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-[var(--text)]">
                      {loading ? "Loading..." : fullName}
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
                      Email address
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-[var(--text)]">
                      {adminEmail || "—"}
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
                      Phone number
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold tabular-nums text-[var(--text)]">
                      {formattedPhone}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-4">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-deep)]"
                    aria-hidden="true"
                  >
                    <Calendar className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      Member since
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold tabular-nums text-[var(--text)]">
                      {formattedJoined}
                    </p>
                  </div>
                </div>
              </div>
            </Card>

            <Card className="space-y-4 lg:col-span-5">
              <CardHeader title="Access and security" />

              <KeyValueList
                items={[
                  { label: "Portal role", value: "Administrator" },
                  { label: "Account status", value: <StatusChip status="active" /> },
                  {
                    label: "Audit trail",
                    value: "All moderation actions logged",
                  },
                  {
                    label: "Password authentication",
                    value: "Enabled",
                  },
                ]}
              />
            </Card>
          </div>

          {/* Bottom Edit Profile Action Bar */}
          <Card className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-base font-semibold text-[var(--text)]">
                Manage administrator settings
              </h3>
              <p className="text-sm text-[var(--text-muted)]">
                Update your contact phone number or change your account
                password.
              </p>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
              <Button
                variant="primary"
                onClick={enterEditMode}
                icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
              >
                Edit profile
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={handleSignOut}
                icon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                className="sm:hidden"
              >
                {t("nav.signOut")}
              </Button>
            </div>
          </Card>
        </div>
      ) : (
        <div className="dash-page-enter grid gap-6 lg:grid-cols-12 lg:items-start">
          <Card className="space-y-4 lg:col-span-7">
            <CardHeader
              title="Edit contact details"
            />

            <form onSubmit={handleSave} className="space-y-4">
              <FormField
                label="Phone number"
                required
              >
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    type="tel"
                    required
                    autoComplete="tel"
                    inputMode="numeric"
                    maxLength={11}
                    pattern="03[0-57][0-9]{8}"
                    value={formPhone}
                    onChange={(e) =>
                      setFormPhone(sanitizePakistaniPhoneInput(e.target.value))
                    }
                    placeholder="03001234567"
                  />
                )}
              </FormField>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button type="submit" loading={saving}>
                  {saving ? "Saving..." : "Save changes"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={saving}
                  onClick={cancelEditMode}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </Card>

          <Card className="space-y-4 lg:col-span-5">
            <CardHeader title="Security" />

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
        userEmail={adminEmail}
      />
    </div>
  );
}
