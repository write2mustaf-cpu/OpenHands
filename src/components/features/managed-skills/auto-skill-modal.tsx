import React from "react";
import { Search, Sparkles, WandSparkles, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { BrandButton } from "#/components/features/settings/brand-button";
import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import {
  MODAL_MAX_WIDTH_VIEWPORT,
  ModalBody,
} from "#/components/shared/modals/modal-body";
import { I18nKey } from "#/i18n/declaration";
import { useManagedSkillsStore } from "#/stores/managed-skills-store";
import { planAutoSkill, type AutoSkillPlan } from "#/utils/auto-skills";
import { cn } from "#/utils/utils";
import { Pill } from "./managed-skill-ui";

interface AutoSkillModalProps {
  onClose: () => void;
  onCreated: (id: string, mode: "created" | "reused") => void;
}

export function AutoSkillModal({ onClose, onCreated }: AutoSkillModalProps) {
  const { t } = useTranslation("openhands");
  const skills = useManagedSkillsStore((state) => state.skills);
  const autoConfig = useManagedSkillsStore((state) => state.autoConfig);
  const addSkill = useManagedSkillsStore((state) => state.addSkill);
  const toggleSkill = useManagedSkillsStore((state) => state.toggleSkill);
  const [goal, setGoal] = React.useState("");
  const [plan, setPlan] = React.useState<AutoSkillPlan | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const analyze = () => {
    setError(null);
    setPlan(
      planAutoSkill(goal, skills, {
        allowGeneric: true,
        maxGenerated: autoConfig.maxGenerated,
      }),
    );
  };

  const createSkill = () => {
    if (!plan?.suggestion) return;
    const id = addSkill(plan.suggestion);
    if (!id) {
      setError(t(I18nKey.SETTINGS$SKILLS_AUTO_EXISTING));
      return;
    }
    onCreated(id, "created");
  };

  const useExisting = () => {
    if (!plan?.match) return;
    if (!plan.match.skill.enabled) {
      toggleSkill(plan.match.skill.id, true);
    }
    onCreated(plan.match.skill.id, "reused");
  };

  return (
    <ModalBackdrop onClose={onClose}>
      <ModalBody
        width="lg"
        testID="managed-skills-auto-modal"
        className={cn(
          "extension-dialog-height items-stretch gap-4 overflow-hidden border border-border",
          MODAL_MAX_WIDTH_VIEWPORT,
        )}
      >
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <WandSparkles className="size-4" aria-hidden />
              </span>
              <h2 className="text-lg font-semibold text-foreground">
                {t(I18nKey.SETTINGS$SKILLS_AUTO_MODAL_TITLE)}
              </h2>
            </div>
            <p className="mt-1 text-xs leading-5 text-tertiary-light">
              {t(I18nKey.SETTINGS$SKILLS_AUTO_MODAL_DESCRIPTION)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(I18nKey.BUTTON$CLOSE)}
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-tertiary-alt hover:bg-surface-raised hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </header>

        <div className="custom-scrollbar-always flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pe-1">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-foreground">
              {t(I18nKey.SETTINGS$SKILLS_AUTO_GOAL_LABEL)}
            </span>
            <textarea
              data-testid="managed-skills-auto-goal"
              value={goal}
              onChange={(event) => {
                setGoal(event.target.value);
                setPlan(null);
                setError(null);
              }}
              rows={3}
              placeholder={t(I18nKey.SETTINGS$SKILLS_AUTO_GOAL_PLACEHOLDER)}
              className="custom-scrollbar-always w-full resize-y rounded-xl border border-border bg-base-secondary px-3 py-2 text-sm text-foreground outline-none placeholder:text-tertiary-alt focus:border-primary/60"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <BrandButton
              type="button"
              variant="primary"
              testId="managed-skills-auto-analyze"
              isDisabled={!goal.trim()}
              startContent={<Search className="size-4" aria-hidden />}
              onClick={analyze}
            >
              {t(I18nKey.SETTINGS$SKILLS_AUTO_ANALYZE)}
            </BrandButton>
            {plan?.intent ? (
              <>
                <Pill tone="success">
                  {t(I18nKey.SETTINGS$SKILLS_AUTO_CONFIDENCE, {
                    value: String(Math.round(plan.intent.confidence * 100)),
                  })}
                </Pill>
                {plan.intent.matchedKeywords.slice(0, 4).map((keyword) => (
                  <Pill key={keyword}>{keyword}</Pill>
                ))}
              </>
            ) : null}
          </div>

          {error ? (
            <p className="rounded-lg border border-feedback-error/30 bg-feedback-error/5 p-2.5 text-xs text-feedback-error">
              {error}
            </p>
          ) : null}

          {plan && !plan.intent && !plan.suggestion ? (
            <p className="rounded-lg border border-border bg-surface-raised p-2.5 text-xs text-tertiary-light">
              {t(I18nKey.SETTINGS$SKILLS_AUTO_NO_INTENT)}
            </p>
          ) : null}

          {plan?.status === "limit" ? (
            <p className="rounded-lg border border-markdown-alert-warning/30 bg-markdown-alert-warning/10 p-2.5 text-xs text-markdown-alert-warning">
              {t(I18nKey.SETTINGS$SKILLS_AUTO_LIMIT)}
            </p>
          ) : null}

          {plan?.match ? (
            <section className="rounded-xl border border-success/30 bg-success/5 p-3">
              <p className="text-xs font-medium text-success">
                {t(I18nKey.SETTINGS$SKILLS_AUTO_MATCH_FOUND)}
              </p>
              <h3 className="mt-1 text-sm font-semibold text-foreground">
                {plan.match.skill.name}
              </h3>
              <p className="mt-1 text-xs text-tertiary-light">
                {plan.match.skill.description ||
                  t(I18nKey.SETTINGS$SKILLS_MANAGER_NO_DESCRIPTION)}
              </p>
              {plan.match.skill.triggers.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1">
                  {plan.match.skill.triggers.slice(0, 6).map((trigger) => (
                    <Pill key={trigger}>{trigger}</Pill>
                  ))}
                </div>
              ) : null}
              <div className="mt-3 flex justify-end">
                <BrandButton
                  type="button"
                  variant="secondary"
                  testId="managed-skills-auto-use-existing"
                  startContent={<Sparkles className="size-4" aria-hidden />}
                  onClick={useExisting}
                >
                  {t(I18nKey.SETTINGS$SKILLS_AUTO_USE_EXISTING)}
                </BrandButton>
              </div>
            </section>
          ) : null}

          {plan?.suggestion ? (
            <section className="rounded-xl border border-border bg-surface-raised p-3">
              <p className="text-xs font-medium text-tertiary-light">
                {t(I18nKey.SETTINGS$SKILLS_AUTO_PREVIEW)}
              </p>
              <h3 className="mt-1 text-sm font-semibold text-foreground">
                {plan.suggestion.name}
              </h3>
              <p className="mt-1 text-xs text-tertiary-light">
                {plan.suggestion.description}
              </p>
              <div className="mt-2 flex flex-wrap gap-1">
                {(plan.suggestion.triggers ?? []).slice(0, 8).map((trigger) => (
                  <Pill key={trigger}>{trigger}</Pill>
                ))}
              </div>
              <pre
                dir="auto"
                className="custom-scrollbar-always mt-3 max-h-52 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-base-secondary p-2.5 text-xs leading-5 text-tertiary-light"
              >
                {plan.suggestion.instructions}
              </pre>
              <div className="mt-3 flex justify-end">
                <BrandButton
                  type="button"
                  variant="primary"
                  testId="managed-skills-auto-create"
                  startContent={<WandSparkles className="size-4" aria-hidden />}
                  onClick={createSkill}
                >
                  {t(I18nKey.SETTINGS$SKILLS_AUTO_CREATE_BUTTON)}
                </BrandButton>
              </div>
            </section>
          ) : null}
        </div>
      </ModalBody>
    </ModalBackdrop>
  );
}
