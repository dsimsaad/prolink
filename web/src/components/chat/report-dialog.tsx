"use client";

import { useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Select, Textarea } from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import { useToast } from "@/components/ui/toast";

const REPORT_REASONS = [
  "Spam",
  "Harassment",
  "Unsafe behaviour",
  "Scam attempt",
  "Other",
] as const;

interface ReportDialogProps {
  open: boolean;
  reporterId: string;
  targetUserId: string;
  targetUserName: string;
  targetJobId: string;
  messageId?: string | null;
  onClose: () => void;
}

export function ReportDialog({
  open,
  reporterId,
  targetUserId,
  targetUserName,
  targetJobId,
  messageId = null,
  onClose,
}: ReportDialogProps) {
  const { toast } = useToast();
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prevOpenKey, setPrevOpenKey] = useState("");

  const openKey = open ? `open:${messageId ?? "conv"}` : "";
  if (openKey !== prevOpenKey) {
    setPrevOpenKey(openKey);
    if (open) {
      setReason(REPORT_REASONS[0]);
      setDetails(messageId ? `Message ID: ${messageId}\n` : "");
      setError(null);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedDetails = details.trim();
    if (trimmedDetails.length > 500) {
      setError("Details cannot exceed 500 characters.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: insertErr } = await supabase.from("reports").insert({
        reporter_id: reporterId,
        target_user_id: targetUserId,
        target_job_id: targetJobId,
        reason,
        details: trimmedDetails || null,
      });

      if (insertErr) {
        throw insertErr;
      }

      toast({
        title: "Report submitted",
        description: "Our moderation team will review this report.",
        tone: "success",
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not submit your report."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={messageId ? "Report message" : "Report conversation"}
      description={`Report ${targetUserName} for review by ProLink administrators.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="chat-report-form"
            variant="destructive"
            loading={submitting}
          >
            {submitting ? "Submitting..." : "Submit report"}
          </Button>
        </>
      }
    >
      <form
        id="chat-report-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
      >
        {error && <InlineAlert tone="danger">{error}</InlineAlert>}

        <FormField label="Reason" required>
          {({ id, describedBy }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              {REPORT_REASONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </Select>
          )}
        </FormField>

        <FormField
          label="Details"
          helperText="Describe what happened. Up to 500 characters."
          rightSlot={
            <span className="text-xs tabular-nums text-[var(--md-on-surface-variant)]">
              {details.length} / 500
            </span>
          }
        >
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              rows={4}
              maxLength={500}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Provide helpful context for the moderation team..."
            />
          )}
        </FormField>
      </form>
    </Dialog>
  );
}
