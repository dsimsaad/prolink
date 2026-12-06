"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { KeyRound, Mail, Phone, Shield, UserPen } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import {
  normalizePakistaniMobilePhone,
  formatPakistaniMobilePhone,
  sanitizePakistaniPhoneInput,
} from "@/utils/phone";
import { useMarketplace } from "../../store/marketplaceStore";
import { ChangePasswordModal } from "@/components/prolink/change-password-modal";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function CustomerProfilePage() {
  const { currentUser } = useMarketplace();
  const userId = currentUser?.id || "";
  const defaultName = currentUser?.name || "Customer";
  const userEmail = currentUser?.email || "";

  const [fullName, setFullName] = useState(defaultName);
  const [phone, setPhone] = useState("");
  const [joinedAt, setJoinedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [isEditing, setIsEditing] = useState(false);
  const [formName, setFormName] = useState(defaultName);
  const [formPhone, setFormPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const [profRes, contactRes, authRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("full_name, created_at")
          .eq("id", userId)
          .maybeSingle(),
        supabase
          .from("contact_details")
          .select("phone")
          .eq("profile_id", userId)
          .maybeSingle(),
        supabase.auth.getUser(),
      ]);

      const loadedName = profRes.data?.full_name || defaultName;
      const loadedPhone = contactRes.data?.phone || "";

      setFullName(loadedName);
      setPhone(loadedPhone);
      setJoinedAt(profRes.data?.created_at ?? authRes.data.user?.created_at ?? null);

      setFormName(loadedName);
      setFormPhone(loadedPhone.replace(/\D/g, "").slice(0, 11));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load profile details."
      );
    } finally {
      setLoading(false);
    }
  }, [userId, defaultName]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadProfile();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadProfile]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    const normalizedPhone = normalizePakistaniMobilePhone(formPhone);
    if (!normalizedPhone) {
      setError("Enter a valid Pakistani mobile number (e.g. 0300-1234567). Prefixes 036, 038, and 039 are not allowed.");
      return;
    }

    setSaving(true);
    setError(null);
    setFeedback(null);

    try {
      const supabase = createClient();
      const { error: upsertPhoneErr } = await supabase
        .from("contact_details")
        .upsert(
          { profile_id: userId, phone: normalizedPhone },
          { onConflict: "profile_id" }
        );
      if (upsertPhoneErr) {
        throw new Error(upsertPhoneErr.message);
      }

      setPhone(normalizedPhone);
      setIsEditing(false);
      setFeedback("Your profile has been updated.");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("prolink:customer-profile-updated"));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save profile changes."
      );
    } finally {
      setSaving(false);
    }
  }

  function handlePhoneChange(e: React.ChangeEvent<HTMLInputElement>) {
    setFormPhone(sanitizePakistaniPhoneInput(e.target.value));
  }

  const initials = getInitials(fullName);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--ink)]">
            Customer Profile
          </h1>
          <p className="mt-1 text-sm text-[var(--body)]">
            View and manage your personal profile details.
          </p>
        </div>

        {!isEditing && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setPasswordModalOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-tint)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] transition hover:bg-[var(--brand-soft)]"
            >
              <KeyRound className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />
              <span>Change Password</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFormName(fullName);
                setFormPhone(phone);
                setFeedback(null);
                setError(null);
                setIsEditing(true);
              }}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold !text-white text-white shadow-2xs transition hover:bg-[var(--brand-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
            >
              <UserPen className="h-4 w-4 !text-white text-white" aria-hidden="true" />
              <span className="!text-white text-white">Edit Profile</span>
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-4 py-3 text-xs font-semibold text-[var(--ink)]"
        >
          {feedback}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] p-4 text-xs font-medium text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-white shadow-2xs">
        {/* Top Banner & Avatar */}
        <div className="border-b border-[var(--border)] bg-[var(--surface-tint)] p-6">
          <div className="flex flex-wrap items-center gap-5">
            <span className="inline-flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-[var(--brand)] text-xl font-extrabold !text-white text-white shadow-sm">
              {initials}
            </span>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-extrabold text-[var(--ink)]">
                  {loading ? "Loading..." : fullName}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--brand)]">
                  <Shield className="h-3 w-3" aria-hidden="true" />
                  <span>Customer</span>
                </span>
              </div>
              <p className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{userEmail || "No email"}</span>
              </p>
            </div>
          </div>
        </div>

        {/* View Details or Edit Form */}
        {isEditing ? (
          <form onSubmit={handleSave} className="space-y-5 p-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="customer-profile-full-name"
                  className="block text-xs font-bold text-[var(--ink)]"
                >
                  Full Name
                </label>
                <input
                  id="customer-profile-full-name"
                  type="text"
                  readOnly
                  disabled
                  value={formName}
                  aria-describedby="customer-profile-name-help"
                  className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--muted)] cursor-not-allowed"
                />
                <p id="customer-profile-name-help" className="mt-1 text-[11px] text-[var(--muted)]">Names cannot be changed from profile settings.</p>
              </div>

              <div>
                <label
                  htmlFor="customer-profile-phone"
                  className="block text-xs font-bold text-[var(--ink)]"
                >
                  Phone Number
                </label>
                <input
                  id="customer-profile-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  inputMode="numeric"
                  maxLength={11}
                  pattern="03[0-57][0-9]{8}"
                  value={formPhone}
                  onChange={handlePhoneChange}
                  placeholder="03001234567"
                  className="mt-1.5 w-full rounded-lg border border-[var(--border)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setError(null);
                }}
                className="cursor-pointer rounded-lg border border-[var(--border)] bg-white px-4 py-2 text-xs font-semibold text-[var(--body)] hover:bg-[var(--surface-tint)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="cursor-pointer rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold !text-white text-white hover:bg-[var(--brand-hover)] disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-6">
            <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-tint)] p-4">
                <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Full Name
                </dt>
                <dd className="mt-1 text-sm font-bold text-[var(--ink)]">
                  {fullName}
                </dd>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-tint)] p-4">
                <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Email Address
                </dt>
                <dd className="mt-1 text-sm font-bold text-[var(--ink)]">
                  {userEmail || "—"}
                </dd>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-tint)] p-4">
                <dt className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  <Phone className="h-3 w-3" aria-hidden="true" />
                  <span>Phone Number</span>
                </dt>
                <dd className="mt-1 text-sm font-bold text-[var(--ink)]">
                  {formatPakistaniMobilePhone(phone) || "Not added yet"}
                </dd>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-tint)] p-4">
                <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Member Since
                </dt>
                <dd className="mt-1 text-sm font-bold text-[var(--ink)]">
                  {joinedAt
                    ? new Date(joinedAt).toLocaleDateString()
                    : "Date unavailable"}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>

      <ChangePasswordModal
        isOpen={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
        userEmail={userEmail}
      />
    </div>
  );
}
