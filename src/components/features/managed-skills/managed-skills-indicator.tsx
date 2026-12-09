import { Sparkles, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import { useActiveManagedSkills } from "#/hooks/use-managed-skills";
import { useManagedSkillsStore } from "#/stores/managed-skills-store";
import { Pill, formatSkillNameList } from "./managed-skill-ui";

interface ManagedSkillsIndicatorProps {
  conversationId: string | null;
}

export function ManagedSkillsIndicator({
  conversationId,
}: ManagedSkillsIndicatorProps) {
  const { t, i18n } = useTranslation("openhands");
  const activeSkills = useActiveManagedSkills();
  const lastRun = useManagedSkillsStore((state) =>
    conversationId ? state.lastRunByConversation[conversationId] : undefined,
  );

  if (activeSkills.length === 0) return null;

  const lastRunSkills = lastRun
    ? activeSkills.filter((skill) => lastRun.skillIds.includes(skill.id))
    : [];
  const shown = activeSkills.slice(0, 3);
  const remaining = activeSkills.length - shown.length;

  return (
    <div
      data-testid="managed-skills-indicator"
      className="mb-1.5 flex min-w-0 flex-wrap items-center gap-1.5 px-1"
    >
      <span className="inline-flex items-center gap-1 text-2xs font-medium text-tertiary-light">
        <Sparkles className="size-3 text-primary" aria-hidden />
        {t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTIVE_IN_CONVERSATION)}
      </span>
      {shown.map((skill) => (
        <Pill key={skill.id}>{skill.name}</Pill>
      ))}
      {remaining > 0 ? <Pill>{`+${remaining}`}</Pill> : null}
      {lastRunSkills.length > 0 ? (
        <span className="inline-flex items-center gap-1 text-2xs text-tertiary-alt">
          <Zap className="size-3 text-markdown-alert-warning" aria-hidden />
          {t(I18nKey.SETTINGS$SKILLS_MANAGER_LAST_RUN, {
            names: formatSkillNameList(
              lastRunSkills.map((skill) => skill.name),
              i18n.language,
            ),
          })}
        </span>
      ) : null}
    </div>
  );
}
