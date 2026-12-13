import type { ReactNode } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { InsightsTabs } from "@/components/admin/insights/insights-tabs";

export default function AdminInsightsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Insights"
        titleKey="admin.insights.title"
        description="Classifier model card, unusual-activity signals for review, and area market segments."
        descriptionKey="admin.insights.description"
      />
      <InsightsTabs />
      {children}
    </div>
  );
}
