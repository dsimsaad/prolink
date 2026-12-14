import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { SupportInboxClient } from "@/components/admin/support-inbox-client";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: `Live Support | Admin | ${siteConfig.name}`,
};

export default function AdminSupportPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Support"
        description="Reply to customer and professional queries in real time and review resolved conversations."
      />
      <SupportInboxClient />
    </div>
  );
}
