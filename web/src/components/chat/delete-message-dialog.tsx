"use client";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

/**
 * Shared confirmation modal for deleting a message across Customer, Professional,
 * and Admin chat/support portals without shifting the surrounding message layout.
 */
export function DeleteMessageDialog({
  open,
  deleting = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  deleting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!deleting) onCancel();
      }}
      title="Delete message"
      maxWidth="sm"
      footer={
        <>
          <Button variant="secondary" disabled={deleting} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            loading={deleting}
            onClick={onConfirm}
          >
            {deleting ? "Deleting..." : "Delete"}
          </Button>
        </>
      }
    >
      <p className="text-sm text-[var(--text-muted)]">
        Delete message? This action cannot be undone.
      </p>
    </Dialog>
  );
}
