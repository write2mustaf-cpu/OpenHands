import React from "react";
import {
  Bold,
  Code2,
  Eye,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Redo2,
  RotateCcw,
  Undo2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ManagedSkill, ManagedSkillDraft } from "#/types/managed-skill";
import { I18nKey } from "#/i18n/declaration";
import { MarkdownRenderer } from "#/components/features/markdown/markdown-renderer";
import { BrandButton } from "#/components/features/settings/brand-button";
import { SettingsInput } from "#/components/features/settings/settings-input";
import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import {
  MODAL_MAX_WIDTH_VIEWPORT,
  ModalBody,
} from "#/components/shared/modals/modal-body";
import { useManagedSkillsStore } from "#/stores/managed-skills-store";
import {
  displayErrorToast,
  displaySuccessToast,
} from "#/utils/custom-toast-handlers";
import {
  formControlMultilineFieldClassName,
  formControlSettingsFieldClassName,
} from "#/utils/form-control-classes";
import {
  buildManagedSkillsContext,
  createManagedSkillFromInput,
  MANAGED_SKILL_LIMITS,
  MANAGED_SKILL_TEMPLATES,
  matchSkillTriggers,
  parseTriggersText,
  slugifySkillName,
  triggersToText,
  validateManagedSkillInput,
  type ManagedSkillValidationIssue,
} from "#/utils/managed-skills";
import { cn } from "#/utils/utils";

interface ManagedSkillEditorModalProps {
  skill: ManagedSkill | null;
  onClose: () => void;
  onSaved: (id: string) => void;
}

type EditorMode = "write" | "preview";

interface TestResult {
  matched: string[];
  context: string;
}

export function ManagedSkillEditorModal({
  skill,
  onClose,
  onSaved,
}: ManagedSkillEditorModalProps) {
  const { t } = useTranslation("openhands");
  const addSkill = useManagedSkillsStore((state) => state.addSkill);
  const updateSkill = useManagedSkillsStore((state) => state.updateSkill);
  const storedDraft = useManagedSkillsStore((state) => state.draft);
  const setDraft = useManagedSkillsStore((state) => state.setDraft);
  const managedSkills = useManagedSkillsStore((state) => state.skills);

  const draft = React.useMemo<ManagedSkillDraft | null>(() => {
    if (!storedDraft) return null;
    if (storedDraft.id === (skill?.id ?? null)) return storedDraft;
    return null;
  }, [skill?.id, storedDraft]);

  const [name, setName] = React.useState(draft?.name ?? skill?.name ?? "");
  const [description, setDescription] = React.useState(
    draft?.description ?? skill?.description ?? "",
  );
  const [version, setVersion] = React.useState(
    draft?.version ?? skill?.version ?? "1.0.0",
  );
  const [triggersText, setTriggersText] = React.useState(
    draft?.triggersText ?? triggersToText(skill?.triggers ?? []),
  );
  const [instructions, setInstructions] = React.useState(
    draft?.instructions ?? skill?.instructions ?? "",
  );
  const [mode, setMode] = React.useState<EditorMode>("write");
  const [templateId, setTemplateId] = React.useState("blank");
  const [testInput, setTestInput] = React.useState("");
  const [testResult, setTestResult] = React.useState<TestResult | null>(null);
  const [errors, setErrors] = React.useState<ManagedSkillValidationIssue[]>([]);
  const [autosavedAt, setAutosavedAt] = React.useState<string | null>(null);

  const historyRef = React.useRef<string[]>([instructions]);
  const [historyIndex, setHistoryIndex] = React.useState(0);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  const clearFieldError = React.useCallback(
    (field: ManagedSkillValidationIssue["field"]) => {
      setErrors((current) => current.filter((issue) => issue.field !== field));
    },
    [],
  );

  const setInstructionsWithHistory = React.useCallback(
    (next: string) => {
      clearFieldError("instructions");
      setInstructions(next);
      const nextHistory = [
        ...historyRef.current.slice(0, historyIndex + 1),
        next,
      ].slice(-120);
      historyRef.current = nextHistory;
      setHistoryIndex(nextHistory.length - 1);
    },
    [clearFieldError, historyIndex],
  );

  const persistDraft = React.useCallback(() => {
    setDraft({
      id: skill?.id ?? null,
      name,
      description,
      version,
      triggersText,
      instructions,
      updatedAt: new Date().toISOString(),
    });
  }, [
    description,
    instructions,
    name,
    setDraft,
    skill?.id,
    triggersText,
    version,
  ]);

  React.useEffect(() => {
    const timeout = setTimeout(() => {
      persistDraft();
      setAutosavedAt(new Date().toISOString());
    }, 700);
    return () => clearTimeout(timeout);
  }, [persistDraft]);

  React.useEffect(() => {
    setTestResult(null);
  }, [description, instructions, name, triggersText]);

  const handleClose = () => {
    persistDraft();
    onClose();
  };

  const applyTemplate = (id: string) => {
    const template = MANAGED_SKILL_TEMPLATES.find((entry) => entry.id === id);
    if (!template) return;
    if (
      (name || description || instructions.trim()) &&
      !window.confirm(
        t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_TEMPLATE_CONFIRM),
      )
    ) {
      return;
    }
    setTemplateId(id);
    setName(template.name);
    setDescription(template.description);
    setVersion(template.version);
    setTriggersText(triggersToText(template.triggers));
    setInstructionsWithHistory(template.instructions);
    setErrors([]);
  };

  const wrapSelection = (
    prefix: string,
    suffix: string,
    placeholder: string,
  ) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = instructions.slice(start, end) || placeholder;
    const next = `${instructions.slice(0, start)}${prefix}${selected}${suffix}${instructions.slice(end)}`;
    setInstructionsWithHistory(next);
    requestAnimationFrame(() => {
      textarea.focus();
      const cursor = start + prefix.length + selected.length;
      textarea.setSelectionRange(cursor, cursor);
    });
  };

  const insertLinePrefix = (prefix: string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const lineStart = instructions.lastIndexOf("\n", start - 1) + 1;
    const next = `${instructions.slice(0, lineStart)}${prefix}${instructions.slice(lineStart)}`;
    setInstructionsWithHistory(next);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(start + prefix.length, start + prefix.length);
    });
  };

  const undo = () => {
    if (historyIndex <= 0) return;
    const nextIndex = historyIndex - 1;
    setHistoryIndex(nextIndex);
    setInstructions(historyRef.current[nextIndex] ?? "");
  };

  const redo = () => {
    if (historyIndex >= historyRef.current.length - 1) return;
    const nextIndex = historyIndex + 1;
    setHistoryIndex(nextIndex);
    setInstructions(historyRef.current[nextIndex] ?? "");
  };

  const runTest = () => {
    const triggers = parseTriggersText(triggersText);
    const matched = matchSkillTriggers({ triggers }, testInput);
    const previewSkill = createManagedSkillFromInput(
      {
        name: name.trim() || t(I18nKey.SETTINGS$NAME),
        description,
        version,
        triggers,
        instructions,
        enabled: true,
      },
      "preview",
      new Date().toISOString(),
    );
    const context = buildManagedSkillsContext({
      skills: [previewSkill],
      revision: 1,
      query: testInput,
      maxChars: 6000,
    });
    setTestResult({ matched, context: context.text });
  };

  const handleSave = () => {
    const triggers = parseTriggersText(triggersText);
    const validation = validateManagedSkillInput({
      name,
      description,
      version,
      triggers,
      instructions,
    });
    setErrors(validation.issues);
    if (!validation.valid) {
      displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_VALIDATION));
      return;
    }

    const nameKey = slugifySkillName(name);
    if (
      managedSkills.some(
        (entry) =>
          entry.id !== skill?.id &&
          slugifySkillName(entry.slug || entry.name) === nameKey,
      )
    ) {
      displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_DUPLICATED));
      return;
    }

    if (skill) {
      if (
        !updateSkill(skill.id, {
          name,
          description,
          version,
          triggers,
          instructions,
        })
      ) {
        displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_ACTION_ERROR));
        return;
      }
      setDraft(null);
      displaySuccessToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_SAVED));
      onSaved(skill.id);
      return;
    }

    const id = addSkill({
      name,
      description,
      version,
      triggers,
      instructions,
      source: "manual",
      kind: "local",
      enabled: true,
    });
    if (!id) {
      displayErrorToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_VALIDATION));
      return;
    }
    setDraft(null);
    displaySuccessToast(t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_SAVED));
    onSaved(id);
  };

  const errorFor = (field: ManagedSkillValidationIssue["field"]) =>
    errors.find((issue) => issue.field === field)?.code;

  const issueLabel = (
    code: ManagedSkillValidationIssue["code"] | undefined,
  ) => {
    if (!code) return undefined;
    const map: Record<ManagedSkillValidationIssue["code"], I18nKey> = {
      name_required: I18nKey.SETTINGS$MCP_ERROR_NAME_REQUIRED,
      name_too_long: I18nKey.SETTINGS$SKILLS_MANAGER_FIELD_TOO_LONG,
      instructions_required:
        I18nKey.SETTINGS$SKILLS_MANAGER_ERROR_INSTRUCTIONS_REQUIRED,
      instructions_too_long: I18nKey.SETTINGS$SKILLS_MANAGER_FIELD_TOO_LONG,
      description_too_long: I18nKey.SETTINGS$SKILLS_MANAGER_FIELD_TOO_LONG,
      trigger_too_long: I18nKey.SETTINGS$SKILLS_MANAGER_FIELD_TOO_LONG,
      too_many_triggers: I18nKey.SETTINGS$SKILLS_MANAGER_TOO_MANY_TRIGGERS,
      invalid_version: I18nKey.SETTINGS$SKILLS_MANAGER_ERROR_INVALID_VERSION,
      invalid_frontmatter:
        I18nKey.SETTINGS$SKILLS_MANAGER_ERROR_INVALID_FRONTMATTER,
    };
    return t(map[code]);
  };

  return (
    <ModalBackdrop onClose={handleClose}>
      <ModalBody
        width="xl"
        testID="managed-skill-editor-modal"
        className={cn(
          "extension-dialog-height items-stretch gap-4 overflow-hidden border border-border",
          MODAL_MAX_WIDTH_VIEWPORT,
        )}
      >
        <header className="flex min-w-0 items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-foreground">
              {t(
                skill
                  ? I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_EDIT
                  : I18nKey.SETTINGS$SKILLS_ADD_MODAL_TITLE,
              )}
            </h2>
            <p className="mt-1 text-xs text-tertiary-light">
              {t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_HINT)}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {autosavedAt ? (
              <span
                data-testid="managed-skill-editor-autosaved"
                className="hidden text-2xs text-tertiary-alt sm:inline"
              >
                {t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_AUTOSAVED)}
              </span>
            ) : null}
            <button
              type="button"
              onClick={handleClose}
              aria-label={t(I18nKey.BUTTON$CLOSE)}
              className="flex size-8 items-center justify-center rounded-lg text-tertiary-alt hover:bg-surface-raised hover:text-foreground"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </header>

        <div className="custom-scrollbar-always flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pe-1">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SettingsInput
              testId="managed-skill-editor-name"
              label={t(I18nKey.SETTINGS$NAME)}
              type="text"
              value={name}
              onChange={(value) => {
                setName(value);
                clearFieldError("name");
              }}
              error={issueLabel(errorFor("name"))}
              showRequiredTag
              maxLength={MANAGED_SKILL_LIMITS.name}
            />
            <SettingsInput
              testId="managed-skill-editor-version"
              label={t(I18nKey.SETTINGS$SKILLS_MANAGER_VERSION)}
              type="text"
              value={version}
              onChange={(value) => {
                setVersion(value);
                clearFieldError("version");
              }}
              placeholder="1.0.0"
              error={issueLabel(errorFor("version"))}
              inputDir="ltr"
              maxLength={MANAGED_SKILL_LIMITS.version}
            />
          </div>

          <SettingsInput
            testId="managed-skill-editor-description"
            label={t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_DESCRIPTION)}
            type="text"
            value={description}
            onChange={(value) => {
              setDescription(value);
              clearFieldError("description");
            }}
            error={issueLabel(errorFor("description"))}
            maxLength={MANAGED_SKILL_LIMITS.description}
          />

          <label className="flex w-full min-w-0 flex-col gap-1.5">
            <span className="text-sm">{t(I18nKey.COMMON$TRIGGERS)}</span>
            <textarea
              data-testid="managed-skill-editor-triggers"
              value={triggersText}
              onChange={(event) => {
                setTriggersText(event.target.value);
                clearFieldError("triggers");
              }}
              rows={3}
              className={formControlMultilineFieldClassName}
            />
            <span className="text-xs text-tertiary-alt">
              {t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_TRIGGERS_HINT)}
            </span>
            {errorFor("triggers") ? (
              <span className="text-xs text-danger">
                {issueLabel(errorFor("triggers"))}
              </span>
            ) : null}
          </label>

          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-sm">
                  {t(I18nKey.SETTINGS$SKILLS_CONTENT)}
                </span>
                <span className="text-2xs text-tertiary-alt">
                  {`${instructions.length}/${MANAGED_SKILL_LIMITS.instructions}`}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <select
                  value={templateId}
                  onChange={(event) => applyTemplate(event.target.value)}
                  data-testid="managed-skill-editor-template"
                  className={cn(
                    formControlSettingsFieldClassName,
                    "h-8 w-auto max-w-48 py-0 text-xs",
                  )}
                >
                  <option value="blank">
                    {t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_TEMPLATE_BLANK)}
                  </option>
                  {MANAGED_SKILL_TEMPLATES.filter(
                    (template) => template.id !== "blank",
                  ).map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-base-secondary p-1">
              <EditorToolButton
                label={t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_BOLD)}
                onClick={() => wrapSelection("**", "**", "نص")}
              >
                <Bold className="size-4" aria-hidden />
              </EditorToolButton>
              <EditorToolButton
                label={t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_ITALIC)}
                onClick={() => wrapSelection("_", "_", "نص")}
              >
                <Italic className="size-4" aria-hidden />
              </EditorToolButton>
              <EditorToolButton
                label={t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_HEADING)}
                onClick={() => insertLinePrefix("## ")}
              >
                <Heading2 className="size-4" aria-hidden />
              </EditorToolButton>
              <EditorToolButton
                label={t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_BULLETS)}
                onClick={() => insertLinePrefix("- ")}
              >
                <List className="size-4" aria-hidden />
              </EditorToolButton>
              <EditorToolButton
                label={t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_NUMBERED)}
                onClick={() => insertLinePrefix("1. ")}
              >
                <ListOrdered className="size-4" aria-hidden />
              </EditorToolButton>
              <EditorToolButton
                label={t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_CODE)}
                onClick={() => wrapSelection("`", "`", "code")}
              >
                <Code2 className="size-4" aria-hidden />
              </EditorToolButton>
              <EditorToolButton
                label={t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_LINK)}
                onClick={() => wrapSelection("[", "](https://)", "رابط")}
              >
                <Link2 className="size-4" aria-hidden />
              </EditorToolButton>
              <span className="mx-1 h-5 w-px bg-border" aria-hidden />
              <EditorToolButton
                label={t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_UNDO)}
                onClick={undo}
                disabled={historyIndex <= 0}
              >
                <Undo2 className="size-4" aria-hidden />
              </EditorToolButton>
              <EditorToolButton
                label={t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_REDO)}
                onClick={redo}
                disabled={historyIndex >= historyRef.current.length - 1}
              >
                <Redo2 className="size-4" aria-hidden />
              </EditorToolButton>
              <span className="ms-auto flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setMode("write")}
                  aria-pressed={mode === "write"}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs",
                    mode === "write"
                      ? "bg-primary/10 text-primary"
                      : "text-tertiary-light hover:text-foreground",
                  )}
                >
                  <RotateCcw className="size-3.5" aria-hidden />
                  {t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_WRITE)}
                </button>
                <button
                  type="button"
                  onClick={() => setMode("preview")}
                  aria-pressed={mode === "preview"}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs",
                    mode === "preview"
                      ? "bg-primary/10 text-primary"
                      : "text-tertiary-light hover:text-foreground",
                  )}
                >
                  <Eye className="size-3.5" aria-hidden />
                  {t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_PREVIEW)}
                </button>
              </span>
            </div>

            {mode === "write" ? (
              <textarea
                ref={textareaRef}
                data-testid="managed-skill-editor-instructions"
                value={instructions}
                onChange={(event) =>
                  setInstructionsWithHistory(event.target.value)
                }
                rows={14}
                className={cn(
                  formControlMultilineFieldClassName,
                  "min-h-64 font-mono text-xs leading-5",
                )}
                dir="auto"
              />
            ) : (
              <div
                data-testid="managed-skill-editor-preview"
                className="min-h-64 rounded-lg border border-border bg-surface-raised p-3 text-sm"
              >
                {instructions.trim() ? (
                  <MarkdownRenderer includeStandard includeHeadings>
                    {instructions}
                  </MarkdownRenderer>
                ) : (
                  <p className="text-xs text-tertiary-alt">
                    {t(I18nKey.SKILLS_MODAL$NO_CONTENT)}
                  </p>
                )}
              </div>
            )}
            {errorFor("instructions") ? (
              <span className="text-xs text-danger">
                {issueLabel(errorFor("instructions"))}
              </span>
            ) : null}
          </div>

          <section className="rounded-xl border border-border bg-base-secondary p-3">
            <h3 className="text-sm font-semibold text-foreground">
              {t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_TEST)}
            </h3>
            <p className="mt-1 text-xs text-tertiary-light">
              {t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_TEST_HINT)}
            </p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                data-testid="managed-skill-editor-test-input"
                value={testInput}
                onChange={(event) => {
                  setTestInput(event.target.value);
                  setTestResult(null);
                }}
                placeholder={t(
                  I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_TEST_PLACEHOLDER,
                )}
                className={formControlSettingsFieldClassName}
              />
              <BrandButton
                type="button"
                variant="secondary"
                testId="managed-skill-editor-test-run"
                isDisabled={!testInput.trim()}
                onClick={runTest}
              >
                {t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_TEST_RUN)}
              </BrandButton>
            </div>
            {testResult ? (
              <div
                data-testid="managed-skill-editor-test-result"
                className="mt-2 space-y-2"
              >
                <p
                  className={cn(
                    "text-xs font-medium",
                    testResult.matched.length > 0
                      ? "text-status-success dark:text-status-success"
                      : "text-markdown-alert-warning dark:text-markdown-alert-warning",
                  )}
                >
                  {testResult.matched.length > 0
                    ? t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_TEST_MATCH, {
                        triggers: testResult.matched.join("، "),
                      })
                    : t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_TEST_NO_MATCH)}
                </p>
                {testResult.context ? (
                  <pre
                    dir="ltr"
                    className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-base-secondary p-2 text-2xs text-tertiary-light"
                  >
                    {testResult.context}
                  </pre>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <span className="text-2xs text-tertiary-alt">
            {t(I18nKey.SETTINGS$SKILLS_MANAGER_EDITOR_AUTOSAVE_HINT)}
          </span>
          <div className="flex gap-2">
            <BrandButton
              type="button"
              variant="secondary"
              onClick={handleClose}
            >
              {t(I18nKey.BUTTON$CANCEL)}
            </BrandButton>
            <BrandButton
              type="button"
              variant="primary"
              testId="managed-skill-editor-save"
              onClick={handleSave}
            >
              {t(I18nKey.BUTTON$SAVE)}
            </BrandButton>
          </div>
        </footer>
      </ModalBody>
    </ModalBackdrop>
  );
}

function EditorToolButton({
  label,
  onClick,
  disabled = false,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="flex size-7 items-center justify-center rounded-md text-tertiary-light hover:bg-surface-raised hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
    >
      {children}
    </button>
  );
}
