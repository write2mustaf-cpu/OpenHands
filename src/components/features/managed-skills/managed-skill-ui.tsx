import { BookOpen, Cloud, PackageCheck, Sparkles } from "lucide-react";
import type { ManagedSkill } from "#/types/managed-skill";
import type { ManagedSkillOrigin } from "#/hooks/use-managed-skills";
import { cn } from "#/utils/utils";
import { statusToneBadgeClassName } from "#/utils/status-tone-classes";

export function ManagedSkillIcon({
  origin,
  className,
}: {
  origin: ManagedSkillOrigin;
  className?: string;
}) {
  const Icon =
    origin === "cloud"
      ? Cloud
      : origin === "catalog"
        ? BookOpen
        : origin === "native"
          ? PackageCheck
          : Sparkles;
  return <Icon className={cn("size-4 shrink-0", className)} aria-hidden />;
}

export function SourceBadge({
  origin,
  label,
}: {
  origin: ManagedSkillOrigin;
  label: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-2xs leading-4",
        origin === "cloud" &&
          cn("border border-info/40", statusToneBadgeClassName.info),
        origin === "catalog" &&
          "border-accent/30 bg-accent/10 text-accent dark:text-accent",
        origin === "native" &&
          cn("border border-success/40", statusToneBadgeClassName.success),
        origin === "managed" &&
          "border-markdown-alert-warning/30 bg-markdown-alert-warning/10 text-markdown-alert-warning dark:text-markdown-alert-warning",
      )}
    >
      <ManagedSkillIcon origin={origin} className="size-3" />
      <span className="truncate">{label}</span>
    </span>
  );
}

export function Pill({
  children,
  tone = "default",
}: {
  children: React.ReactNode;
  tone?: "default" | "success" | "warning" | "danger";
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-2xs leading-4",
        tone === "default" && "bg-surface-raised text-tertiary-light",
        tone === "success" && statusToneBadgeClassName.success,
        tone === "warning" &&
          "bg-markdown-alert-warning/10 text-markdown-alert-warning dark:text-markdown-alert-warning",
        tone === "danger" && "bg-feedback-error/10 text-feedback-error",
      )}
    >
      {children}
    </span>
  );
}

export function formatSkillNameList(names: string[], locale: string): string {
  try {
    return new Intl.ListFormat(locale, {
      style: "short",
      type: "conjunction",
    }).format(names);
  } catch {
    return names.join(", ");
  }
}

export function formatSkillDate(
  value: string | null | undefined,
  locale: string,
): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function skillOriginLabelKey(origin: ManagedSkillOrigin) {
  switch (origin) {
    case "cloud":
      return "SETTINGS$SKILLS_MANAGER_SOURCE_CLOUD";
    case "catalog":
      return "SETTINGS$SKILLS_MANAGER_SOURCE_CATALOG";
    case "native":
      return "SETTINGS$SKILLS_MANAGER_SOURCE_INSTALLED";
    default:
      return "SETTINGS$SKILLS_MANAGER_SOURCE_LOCAL";
  }
}

export function downloadTextFile(
  filename: string,
  content: string,
  type = "text/markdown;charset=utf-8",
): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeSkillFilename(skill: Pick<ManagedSkill, "slug" | "name">) {
  return `${skill.slug || "skill"}.md`;
}
