import { Settings2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import { useNavigation } from "#/context/navigation-context";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import {
  useManagedSkillsStore,
  isSkillActiveForConversation,
} from "#/stores/managed-skills-store";
import { ToggleSwitch } from "#/ui/toggle-switch";
import {
  Pill,
  ManagedSkillIcon,
} from "#/components/features/managed-skills/managed-skill-ui";

interface ConversationManagedSkillsSectionProps {
  onClose: () => void;
}

export function ConversationManagedSkillsSection({
  onClose,
}: ConversationManagedSkillsSectionProps) {
  const { t } = useTranslation("openhands");
  const { navigate } = useNavigation();
  const { conversationId } = useOptionalConversationId();
  const skills = useManagedSkillsStore((state) => state.skills);
  const overrides = useManagedSkillsStore(
    (state) => state.conversationOverrides,
  );
  const setConversationSkill = useManagedSkillsStore(
    (state) => state.setConversationSkill,
  );

  if (skills.length === 0) return null;
  const override = conversationId ? overrides[conversationId] : undefined;

  return (
    <section
      data-testid="conversation-managed-skills-section"
      className="border-b border-border"
    >
      <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-3">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-foreground">
            {t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTIVE_IN_CONVERSATION)}
          </h3>
          <p className="mt-0.5 text-2xs text-tertiary-alt">
            {t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTIVE_HINT)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            onClose();
            navigate("/skills?view=manager");
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-2xs text-tertiary-light hover:bg-surface-raised hover:text-foreground"
        >
          <Settings2 className="size-3.5" aria-hidden />
          {t(I18nKey.SETTINGS$SKILLS_MANAGER_OPEN_MANAGER)}
        </button>
      </div>

      <div className="divide-y divide-border/70">
        {skills.map((skill) => {
          const active = isSkillActiveForConversation(
            skill,
            conversationId,
            override,
          );
          const isOverride =
            Boolean(conversationId) &&
            (override?.enabled.includes(skill.id) ||
              override?.disabled.includes(skill.id));
          return (
            <div
              key={skill.id}
              className="flex items-center gap-2 px-3 py-2"
              data-testid={`conversation-managed-skill-${skill.id}`}
            >
              <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-tertiary-light">
                <ManagedSkillIcon origin="managed" className="size-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-xs font-medium text-foreground">
                    {skill.name}
                  </span>
                  {isOverride ? (
                    <Pill tone="warning">
                      {t(I18nKey.SETTINGS$SKILLS_MANAGER_THIS_CONVERSATION)}
                    </Pill>
                  ) : null}
                </div>
                <p className="truncate text-2xs text-tertiary-alt">
                  {skill.description ||
                    t(I18nKey.SETTINGS$SKILLS_MANAGER_NO_DESCRIPTION)}
                </p>
              </div>
              <ToggleSwitch
                enabled={active}
                label={t(
                  active
                    ? I18nKey.SETTINGS$SKILLS_DISABLE_SKILL
                    : I18nKey.SETTINGS$SKILLS_ENABLE_SKILL,
                )}
                onToggle={() => {
                  if (!conversationId) return;
                  setConversationSkill(conversationId, skill.id, !active);
                }}
                disabled={!conversationId}
                className="shrink-0"
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
