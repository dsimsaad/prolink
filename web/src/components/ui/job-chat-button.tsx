"use client";

import { useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { MessageSquare } from "lucide-react";
import { resolveOrEnsureJobConversationId } from "@/lib/chat/open-job-chat";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  Button,
  ButtonLink,
  type ButtonSize,
  type ButtonVariant,
} from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

interface JobChatButtonProps {
  jobId: string;
  conversationId?: string | null;
  portal: "customer" | "professional";
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

export function JobChatButton({
  jobId,
  conversationId,
  portal,
  label,
  variant = "soft",
  size = "md",
  className,
}: JobChatButtonProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { pick } = useLanguage();
  const [opening, setOpening] = useState(false);

  const basePath = portal === "professional" ? "/pro/messages" : "/dashboard/messages";
  const resolvedLabel = label ?? pick("Chat", "چیٹ");

  if (conversationId) {
    return (
      <ButtonLink
        href={`${basePath}/${encodeURIComponent(conversationId)}`}
        variant={variant}
        size={size}
        className={className}
        icon={<MessageSquare className="h-4 w-4" aria-hidden="true" />}
        onClick={(e) => e.stopPropagation()}
      >
        {resolvedLabel}
      </ButtonLink>
    );
  }

  async function handleClick(e: MouseEvent<HTMLButtonElement>) {
    e.stopPropagation();
    if (opening) return;
    setOpening(true);
    try {
      const convId = await resolveOrEnsureJobConversationId(jobId);
      if (convId) {
        router.push(`${basePath}/${encodeURIComponent(convId)}`);
        return;
      }
      toast({
        title: pick("Chat thread unavailable", "چیٹ دستیاب نہیں ہے"),
        description: pick(
          "Opening your messages inbox instead.",
          "اس کی بجائے آپ کا پیغامات کا ان باکس کھولا جا رہا ہے۔"
        ),
        tone: "info",
      });
      router.push(basePath);
    } finally {
      setOpening(false);
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      loading={opening}
      className={className}
      icon={<MessageSquare className="h-4 w-4" aria-hidden="true" />}
      onClick={(e) => void handleClick(e)}
    >
      {resolvedLabel}
    </Button>
  );
}
