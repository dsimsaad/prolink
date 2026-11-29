"use client";

import { useState, type FormEvent } from "react";
import { sendAdminAnnouncement } from "@/lib/api/admin";
import type { AdminAnnouncementAudience } from "@/lib/admin/types";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  FormField,
  Input,
  RadioGroup,
  Textarea,
} from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import { useToast } from "@/components/ui/toast";

const AUDIENCE_OPTIONS: {
  value: AdminAnnouncementAudience;
  label: string;
  description: string;
}[] = [
  {
    value: "customers",
    label: "Customers",
    description: "Active customer accounts (non-professional)",
  },
  {
    value: "professionals",
    label: "Professionals",
    description: "Approved active professionals",
  },
  {
    value: "both",
    label: "Both (Customers & Professionals)",
    description: "All active customers and professionals",
  },
];

export function SendAnnouncementDialog({
  open,
  onClose,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  onSent?: () => void;
}) {
  const { toast } = useToast();
  const [audience, setAudience] = useState<AdminAnnouncementAudience>("both");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function resetForm() {
    setAudience("both");
    setTitle("");
    setMessage("");
    setErrorMsg(null);
  }

  function handleClose() {
    if (submitting) return;
    setErrorMsg(null);
    onClose();
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const cleanTitle = title.trim();
    const cleanMessage = message.trim();

    if (cleanTitle.length < 3 || cleanTitle.length > 120) {
      setErrorMsg("Announcement title must be between 3 and 120 characters.");
      return;
    }

    if (cleanMessage.length < 5 || cleanMessage.length > 1000) {
      setErrorMsg("Announcement message must be between 5 and 1000 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await sendAdminAnnouncement({
        audience,
        title: cleanTitle,
        message: cleanMessage,
      });

      const recipientWord =
        result.recipientCount === 1 ? "recipient" : "recipients";
      toast({
        title: "Announcement sent",
        description: `Delivered to ${result.recipientCount} ${recipientWord} (${result.audience}).`,
        tone: "success",
      });
      resetForm();
      onSent?.();
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to send platform announcement."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      maxWidth="lg"
      title="Send announcement"
      description="Deliver an in-app notification to active Customers, Professionals, or Both."
      footer={
        <>
          <Button
            variant="secondary"
            disabled={submitting}
            onClick={handleClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="admin-announcement-form"
            loading={submitting}
          >
            {submitting ? "Sending..." : "Send announcement"}
          </Button>
        </>
      }
    >
      <form
        id="admin-announcement-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
        noValidate
      >
        <RadioGroup
          legend="Target audience"
          name="announcementAudience"
          columns={1}
          required
          value={audience}
          onChange={setAudience}
          options={AUDIENCE_OPTIONS}
        />

        <FormField
          label="Title"
          required
          helperText="Between 3 and 120 characters."
          rightSlot={
            <span className="text-xs tabular-nums text-[var(--text-muted)]">
              {title.trim().length} / 120
            </span>
          }
        >
          {({ id, describedBy }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              type="text"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Scheduled maintenance tonight at 11 PM"
              required
            />
          )}
        </FormField>

        <FormField
          label="Message"
          required
          helperText="Between 5 and 1000 characters."
          rightSlot={
            <span className="text-xs tabular-nums text-[var(--text-muted)]">
              {message.trim().length} / 1000
            </span>
          }
        >
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              rows={4}
              maxLength={1000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write the announcement details that recipients will see in their notification feed."
              required
            />
          )}
        </FormField>

        {errorMsg && <InlineAlert tone="danger">{errorMsg}</InlineAlert>}
      </form>
    </Dialog>
  );
}
