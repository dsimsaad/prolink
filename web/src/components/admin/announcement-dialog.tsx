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
import { useLanguage } from "@/lib/i18n/LanguageContext";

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
  const { t, pick } = useLanguage();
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

  const audienceOptions: {
    value: AdminAnnouncementAudience;
    label: string;
    description: string;
  }[] = [
    {
      value: "customers",
      label: t("admin.announcement.audienceCustomers"),
      description: pick(
        "Active customer accounts (non-professional)",
        "فعال صارف اکاؤنٹس (غیر پروفیشنل)"
      ),
    },
    {
      value: "professionals",
      label: t("admin.announcement.audiencePros"),
      description: pick(
        "Approved active professionals",
        "منظور شدہ فعال پروفیشنلز"
      ),
    },
    {
      value: "both",
      label: t("admin.announcement.audienceAll"),
      description: pick(
        "All active customers and professionals",
        "تمام فعال صارفین اور پروفیشنلز"
      ),
    },
  ];

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      maxWidth="lg"
      title={t("admin.announcement.title")}
      description={t("admin.announcement.subtitle")}
      footer={
        <>
          <Button
            variant="secondary"
            disabled={submitting}
            onClick={handleClose}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            form="admin-announcement-form"
            loading={submitting}
          >
            {submitting ? t("contact.sending") : t("admin.announcement.send")}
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
          legend={t("admin.announcement.audience")}
          name="announcementAudience"
          columns={1}
          required
          value={audience}
          onChange={setAudience}
          options={audienceOptions}
        />

        <FormField
          label={t("admin.announcement.subject")}
          required
          helperText={pick("Between 3 and 120 characters.", "3 سے 120 حروف کے درمیان۔")}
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
              placeholder={pick(
                "e.g. Scheduled maintenance tonight at 11 PM",
                "مثلاً آج رات 11 بجے سسٹم اپڈیٹ"
              )}
              required
            />
          )}
        </FormField>

        <FormField
          label={t("admin.announcement.body")}
          required
          helperText={pick("Between 5 and 1000 characters.", "5 سے 1000 حروف کے درمیان۔")}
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
              placeholder={pick(
                "Write the announcement details that recipients will see in their notification feed.",
                "اعلان کی تفصیل لکھیں جو صارفین کو ان کے نوٹیفکیشنز میں نظر آئے گی۔"
              )}
              required
            />
          )}
        </FormField>

        {errorMsg && <InlineAlert tone="danger">{errorMsg}</InlineAlert>}
      </form>
    </Dialog>
  );
}
