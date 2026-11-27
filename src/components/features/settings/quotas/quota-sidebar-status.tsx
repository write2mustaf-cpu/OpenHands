import { Hammer, Sparkles } from "lucide-react";
import { NavigationLink } from "#/components/shared/navigation-link";
import { useQuota } from "#/hooks/use-quota";
import { cn } from "#/utils/utils";
import { useQuotaCopy } from "./quota-copy";

export function QuotaSidebarStatus() {
  const copy = useQuotaCopy();
  const quota = useQuota();

  if (!quota.ready || !quota.storageAvailable) return null;

  const low = quota.create.remaining <= 2 || quota.build.remaining <= 4;
  const label = `${copy.sidebarLabel}: ${copy.historyCreate} ${quota.create.remaining}/${quota.create.limit}, ${copy.historyBuild} ${quota.build.remaining}/${quota.build.limit}`;

  return (
    <NavigationLink
      to="/settings/quotas"
      data-testid="sidebar-quota-status"
      aria-label={label}
      title={label}
      className={cn(
        "flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs transition-colors",
        low
          ? "border-feedback-warning/40 bg-feedback-warning/10 text-feedback-warning"
          : "border-border bg-base-secondary/40 text-muted hover:bg-base-secondary/70",
      )}
    >
      <span className="flex items-center gap-1.5">
        <Sparkles className="size-3.5 shrink-0" aria-hidden />
        <span className="font-medium text-contrast">
          {quota.create.remaining}
          <span className="font-normal text-muted">/{quota.create.limit}</span>
        </span>
      </span>
      <span className="flex items-center gap-1.5">
        <Hammer className="size-3.5 shrink-0" aria-hidden />
        <span className="font-medium text-contrast">
          {quota.build.remaining}
          <span className="font-normal text-muted">/{quota.build.limit}</span>
        </span>
      </span>
    </NavigationLink>
  );
}
