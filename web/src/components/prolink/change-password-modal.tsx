"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input } from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";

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
      title="Change password"
      description="Choose a new password for your ProLink account."
    >
      <div className="space-y-4">
        {error && <InlineAlert tone="danger">{error}</InlineAlert>}
        {forgotNotice && <InlineAlert tone="success">{forgotNotice}</InlineAlert>}
        {success && <InlineAlert tone="success">{success}</InlineAlert>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField
            label="Current password"
            required
            rightSlot={
              <button
                type="button"
                onClick={() => void handleForgotPassword()}
                disabled={forgotLoading}
                className="text-xs font-medium text-[var(--primary)] hover:underline disabled:opacity-50"
              >
                {forgotLoading ? "Sending link..." : "Forgot password"}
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
                  placeholder="Enter current password"
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword((v) => !v)}
                  aria-label={
                    showCurrentPassword
                      ? "Hide current password"
                      : "Show current password"
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[#EEF6F1] hover:text-[#0F6B3E]"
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

          <FormField label="New password" required helperText="At least 8 characters.">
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
                  placeholder="Enter new password"
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  aria-label={
                    showNewPassword ? "Hide new password" : "Show new password"
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[#EEF6F1] hover:text-[#0F6B3E]"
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

          <FormField label="Confirm new password" required>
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
                  placeholder="Re-enter new password"
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[#EEF6F1] hover:text-[#0F6B3E]"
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
              {success ? "Close" : "Cancel"}
            </Button>
            <Button type="submit" loading={submitting}>
              {submitting ? "Updating..." : "Update password"}
            </Button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
