"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input } from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  userEmail: string;
}

export function ChangePasswordModal({
  isOpen,
  onClose,
  userEmail,
}: ChangePasswordModalProps) {
  const { t, pick } = useLanguage();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [forgotNotice, setForgotNotice] = useState<string | null>(null);

  function handleClose() {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setError(null);
    setSuccess(null);
    setForgotNotice(null);
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    onClose();
  }

  async function handleForgotPassword() {
    setForgotLoading(true);
    setForgotNotice(null);
    setError(null);

    try {
      const supabase = createClient();
      let targetEmail = userEmail;
      if (!targetEmail) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        targetEmail = user?.email || "";
      }

      if (!targetEmail) {
        setError("Unable to find an account email to send the reset link.");
        return;
      }

      const callbackUrl = `${window.location.origin}/auth/callback?next=/dashboard/profile`;
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        targetEmail,
        { redirectTo: callbackUrl }
      );

      if (resetErr) {
        setError(resetErr.message);
      } else {
        setForgotNotice(
          `A password reset link has been sent to ${targetEmail}.`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to send password recovery email."
      );
    } finally {
      setForgotLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setForgotNotice(null);

    if (!currentPassword.trim()) {
      setError("Please enter your current password.");
      return;
    }

    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters long.");
      return;
    }

    if (newPassword === currentPassword) {
      setError("New password cannot be the same as your current password.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      let targetEmail = userEmail;
      if (!targetEmail) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        targetEmail = user?.email || "";
      }

      if (!targetEmail) {
        setError("Unable to verify user account. Please refresh and try again.");
        setSubmitting(false);
        return;
      }

      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: targetEmail,
        password: currentPassword,
      });

      if (signInErr) {
        setError("Current password is incorrect.");
        setSubmitting(false);
        return;
      }

      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateErr) {
        setError(updateErr.message);
        setSubmitting(false);
        return;
      }

      setSuccess("Your password has been changed.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to change password."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={isOpen}
      onClose={handleClose}
      title={t("password.title")}
      description={pick(
        "Choose a new password for your ProLink account.",
        "اپنے ProLink اکاؤنٹ کے لیے نیا پاس ورڈ منتخب کریں۔"
      )}
    >
      <div className="space-y-4">
        {error && <InlineAlert tone="danger">{error}</InlineAlert>}
        {forgotNotice && <InlineAlert tone="success">{forgotNotice}</InlineAlert>}
        {success && <InlineAlert tone="success">{success}</InlineAlert>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField
            label={t("password.current")}
            required
            rightSlot={
              <button
                type="button"
                onClick={() => void handleForgotPassword()}
                disabled={forgotLoading}
                className="text-xs font-medium text-[var(--primary)] hover:underline disabled:opacity-50"
              >
                {forgotLoading
                  ? pick("Sending link...", "لنک بھیجا جا رہا ہے...")
                  : t("auth.forgotPassword")}
              </button>
            }
          >
            {({ id, describedBy, hasError }) => (
              <div className="relative">
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  hasError={hasError}
                  type={showCurrentPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={pick("Enter current password", "موجودہ پاس ورڈ درج کریں")}
                  required
                  className="pe-10"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword((v) => !v)}
                  aria-label={
                    showCurrentPassword
                      ? t("auth.hidePassword")
                      : t("auth.showPassword")
                  }
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--brand)]"
                >
                  {showCurrentPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            )}
          </FormField>

          <FormField
            label={t("password.new")}
            required
            helperText={pick("At least 8 characters.", "کم از کم 8 حروف۔")}
          >
            {({ id, describedBy, hasError }) => (
              <div className="relative">
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  hasError={hasError}
                  type={showNewPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={pick("Enter new password", "نیا پاس ورڈ درج کریں")}
                  required
                  className="pe-10"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  aria-label={
                    showNewPassword
                      ? t("auth.hidePassword")
                      : t("auth.showPassword")
                  }
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--brand)]"
                >
                  {showNewPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            )}
          </FormField>

          <FormField label={t("password.confirm")} required>
            {({ id, describedBy, hasError }) => (
              <div className="relative">
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  hasError={hasError}
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={pick("Re-enter new password", "نیا پاس ورڈ دوبارہ درج کریں")}
                  required
                  className="pe-10"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={
                    showConfirmPassword
                      ? t("auth.hidePassword")
                      : t("auth.showPassword")
                  }
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--brand)]"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            )}
          </FormField>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button variant="secondary" onClick={handleClose}>
              {success ? t("common.close") : t("common.cancel")}
            </Button>
            <Button type="submit" loading={submitting}>
              {submitting ? t("password.updating") : t("password.update")}
            </Button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
