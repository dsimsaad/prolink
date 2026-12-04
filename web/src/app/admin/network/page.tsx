import { Radio } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export default function AdminNetworkPlaceholderPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Network health"
        titleKey="admin.network.title"
        description="Socket diagnostics, heartbeat telemetry, and connection pool status."
        descriptionKey="admin.network.description"
      />

      <Card>
        <EmptyState
          icon={<Radio className="h-6 w-6" />}
          title="Telemetry feed is not connected yet"
          description="Once connected, this page will display WebSocket heartbeat metrics, latency distributions, and connection pool health."
        />
      </Card>
    </div>
  );
}
