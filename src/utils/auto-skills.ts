import type { ManagedSkill, ManagedSkillInput } from "#/types/managed-skill";
import {
  MANAGED_SKILL_TEMPLATES,
  slugifySkillName,
} from "#/utils/managed-skills";
import { normalizeSearchText } from "#/utils/search-normalization";

interface AutoSkillRule {
  templateId: string;
  keywords: string[];
}

/**
 * Capability keywords are matched against the user's request. Keep entries
 * lowercase and in the same folded form produced by `normalizeSearchText`.
 */
const AUTO_SKILL_RULES: AutoSkillRule[] = [
  {
    templateId: "code-review",
    keywords: [
      "review",
      "مراجعة",
      "مراجعه",
      "راجع",
      "راجعه",
      "pull request",
      "pr",
      "diff",
      "تدقيق",
    ],
  },
  {
    templateId: "testing",
    keywords: [
      "test",
      "tests",
      "testing",
      "اختبار",
      "اختبارات",
      "pytest",
      "vitest",
      "jest",
      "playwright",
      "unit",
      "اختبر",
      "فحص",
    ],
  },
  {
    templateId: "arabic-docs",
    keywords: [
      "docs",
      "documentation",
      "readme",
      "توثيق",
      "وثق",
      "شرح",
      "document",
    ],
  },
  {
    templateId: "rtl-ui",
    keywords: [
      "rtl",
      "ui",
      "ux",
      "arabic",
      "عربي",
      "واجهة",
      "واجهه",
      "تصميم",
      "a11y",
      "accessibility",
    ],
  },
  {
    templateId: "debugging",
    keywords: [
      "debug",
      "bug",
      "error",
      "fix",
      "خطأ",
      "خطا",
      "إصلاح",
      "اصلاح",
      "أصلح",
      "اصلح",
      "تصحيح",
    ],
  },
  {
    templateId: "security",
    keywords: [
      "security",
      "secure",
      "vulnerability",
      "auth",
      "أمان",
      "امان",
      "آمن",
      "ثغرة",
      "ثغره",
      "تشفير",
      "صلاحيات",
    ],
  },
  {
    templateId: "performance",
    keywords: [
      "performance",
      "slow",
      "optimize",
      "أداء",
      "اداء",
      "بطيء",
      "تحسين",
      "سرعة",
      "سرعه",
      "ذاكرة",
    ],
  },
  {
    templateId: "git-workflow",
    keywords: [
      "git",
      "commit",
      "branch",
      "merge",
      "rebase",
      "فرع",
      "دمج",
      "التزام",
    ],
  },
  {
    templateId: "api-integration",
    keywords: [
      "api",
      "endpoint",
      "rest",
      "backend",
      "خادم",
      "واجهة برمجة",
      "طلب",
    ],
  },
  {
    templateId: "database",
    keywords: [
      "database",
      "sql",
      "query",
      "migration",
      "قاعدة بيانات",
      "استعلام",
      "هجرة",
    ],
  },
  {
    templateId: "deployment",
    keywords: [
      "deploy",
      "deployment",
      "docker",
      "ci",
      "build",
      "نشر",
      "انشر",
      "بناء",
      "حاوية",
    ],
  },
  {
    templateId: "planning",
    keywords: [
      "plan",
      "planning",
      "architecture",
      "design",
      "خطة",
      "خطط",
      "تخطيط",
      "معمارية",
    ],
  },
  {
    templateId: "translation",
    keywords: [
      "translate",
      "translation",
      "i18n",
      "locale",
      "ترجمة",
      "ترجم",
      "تعريب",
      "لغات",
    ],
  },
  {
    templateId: "android",
    keywords: [
      "android",
      "apk",
      "gradle",
      "kotlin",
      "أندرويد",
      "اندرويد",
      "بناء التطبيق",
    ],
  },
];

export interface AutoSkillIntent {
  templateId: string;
  name: string;
  description: string;
  triggers: string[];
  instructions: string;
  matchedKeywords: string[];
  confidence: number;
}

export interface AutoSkillMatch {
  skill: ManagedSkill;
  score: number;
  reasons: string[];
}

export type AutoSkillPlanStatus =
  "matched" | "create" | "generic" | "no-intent" | "limit" | "duplicate";

export interface AutoSkillPlan {
  goal: string;
  intent: AutoSkillIntent | null;
  match: AutoSkillMatch | null;
  suggestion: ManagedSkillInput | null;
  status: AutoSkillPlanStatus;
  generated: boolean;
}

export interface PlanAutoSkillOptions {
  allowGeneric?: boolean;
  maxGenerated?: number;
}

function tokenize(value: string): string[] {
  return value
    .split(/[^a-z0-9\u0600-\u06ff]+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function keywordMatches(
  normalized: string,
  tokens: string[],
  keyword: string,
): boolean {
  const needle = normalizeSearchText(keyword);
  if (!needle) return false;
  if (needle.includes(" ")) return normalized.includes(needle);
  return tokens.some((token) => {
    if (token === needle) return true;
    if (!/[\u0600-\u06ff]/.test(needle)) {
      if (needle.length < 4) return false;
      if (
        ["s", "es", "ing", "ed", "d"].some(
          (suffix) => token === `${needle}${suffix}`,
        )
      ) {
        return true;
      }
      return needle.endsWith("e") && token === `${needle.slice(0, -1)}ing`;
    }
    if (token.startsWith(needle)) return true;
    // Arabic definite article and common conjunction prefixes.
    return (
      (token.startsWith("ال") && token.slice(2) === needle) ||
      (token.startsWith("و") && token.slice(1) === needle) ||
      (token.startsWith("بال") && token.slice(3) === needle) ||
      (token.startsWith("كال") && token.slice(3) === needle)
    );
  });
}

function templateFor(templateId: string) {
  return MANAGED_SKILL_TEMPLATES.find((entry) => entry.id === templateId);
}

export function detectAutoSkillIntent(goal: string): AutoSkillIntent | null {
  const normalized = normalizeSearchText(goal);
  if (!normalized) return null;
  const tokens = tokenize(normalized);
  let best: { rule: AutoSkillRule; matched: string[] } | null = null;

  for (const rule of AUTO_SKILL_RULES) {
    const matched = rule.keywords.filter((keyword) =>
      keywordMatches(normalized, tokens, keyword),
    );
    if (matched.length === 0) continue;
    if (!best || matched.length > best.matched.length) {
      best = { rule, matched };
    }
  }

  if (!best) return null;
  const template = templateFor(best.rule.templateId);
  if (!template) return null;
  return {
    templateId: template.id,
    name: template.name,
    description: template.description,
    triggers: template.triggers,
    instructions: template.instructions,
    matchedKeywords: best.matched,
    confidence: Math.min(0.95, 0.55 + best.matched.length * 0.12),
  };
}

function skillSlug(skill: Pick<ManagedSkill, "name" | "slug">): string {
  return slugifySkillName(skill.slug || skill.name);
}

export function findAutoSkillMatch(
  goal: string,
  skills: ManagedSkill[],
  intent: AutoSkillIntent,
): AutoSkillMatch | null {
  const normalizedGoal = normalizeSearchText(goal);
  let best: AutoSkillMatch | null = null;

  for (const skill of skills) {
    if (skill.instructions.trim().length === 0) continue;
    const name = normalizeSearchText(skill.name);
    const description = normalizeSearchText(skill.description);
    const instructions = normalizeSearchText(
      skill.instructions.slice(0, 4_000),
    );
    const triggers = skill.triggers.map(normalizeSearchText);
    const reasons: string[] = [];
    let score = 0;

    if (skillSlug(skill) === slugifySkillName(intent.name)) {
      score += 10;
      reasons.push("template");
    }
    if (name && normalizedGoal.includes(name)) {
      score += 8;
      reasons.push("goal-name");
    }
    if (name && keywordMatches(name, tokenize(name), intent.name)) {
      score += 5;
      reasons.push("name");
    }
    for (const keyword of intent.triggers) {
      const needle = normalizeSearchText(keyword);
      if (!needle) continue;
      if (triggers.some((trigger) => trigger.includes(needle))) {
        score += 6;
        reasons.push(`trigger:${keyword}`);
        break;
      }
    }
    for (const keyword of [...intent.triggers, ...intent.matchedKeywords]) {
      if (keywordMatches(name, tokenize(name), keyword)) {
        score += 4;
        reasons.push(`name:${keyword}`);
        break;
      }
    }
    for (const keyword of [...intent.triggers, ...intent.matchedKeywords]) {
      if (keywordMatches(description, tokenize(description), keyword)) {
        score += 2;
        reasons.push(`description:${keyword}`);
        break;
      }
    }
    for (const keyword of [...intent.triggers, ...intent.matchedKeywords]) {
      if (keywordMatches(instructions, tokenize(instructions), keyword)) {
        score += 1;
        reasons.push(`instructions:${keyword}`);
        break;
      }
    }

    if (score >= 4 && (!best || score > best.score)) {
      best = { skill, score, reasons };
    }
  }

  return best;
}

function buildTemplateSuggestion(
  goal: string,
  intent: AutoSkillIntent,
): ManagedSkillInput {
  return {
    name: intent.name,
    description: intent.description,
    version: "1.0.0",
    triggers: intent.triggers,
    instructions: intent.instructions,
    source: "auto",
    enabled: true,
    autoGenerated: true,
    autoGeneratedReason: goal.trim().slice(0, 160),
  };
}

function goalTitle(goal: string): string {
  const cleaned = goal
    .replace(
      /^(?:من فضلك|رجاء|أرجو|اريد|أريد|اضف|أضف|انشئ|أنشئ|طور|حسن|حسّن|create|add|build|make|develop|generate)\s+/gi,
      "",
    )
    .replace(/^(?:لي|لنا|مهارة|skill)\s+/gi, "")
    .replace(/[.!?،؛]+$/g, "")
    .trim();
  return (cleaned || goal.trim()).slice(0, 60) || "مهارة مخصصة";
}

export function buildGenericAutoSkill(goal: string): ManagedSkillInput {
  const name = goalTitle(goal);
  const triggers = Array.from(
    new Set(
      tokenize(normalizeSearchText(goal))
        .filter((token) => token.length >= 3)
        .slice(0, 8),
    ),
  );
  return {
    name,
    description: "مهارة مولّدة تلقائياً من هدف المستخدم وقابلة للتعديل.",
    version: "1.0.0",
    triggers,
    instructions: `# ${name}

## الهدف
${goal.trim().slice(0, 1_500)}

## متى تُستخدم
استخدم هذه المهارة عندما يطلب المستخدم عملاً مرتبطاً بالهدف أعلاه.

## خطوات العمل
1. افحص السياق والملفات ذات الصلة قبل التنفيذ.
2. قسّم العمل إلى خطوات صغيرة قابلة للتحقق.
3. نفّذ الحل الأبسط الذي يحقق الهدف دون كسر الوظائف الحالية.
4. اختبر النتيجة وأصلح أي خطأ يظهر.
5. أبلغ بما تم تنفيذه وما لم يُختبر بوضوح.

## معايير الإنجاز
- النتيجة تعمل فعلياً وليست واجهة فقط.
- لا توجد أسرار أو بيانات حساسة في الكود أو السجلات.
- البناء والاختبارات ذات الصلة ناجحة.
- التغييرات موثقة عند الحاجة.`,
    source: "auto",
    enabled: true,
    autoGenerated: true,
    autoGeneratedReason: goal.trim().slice(0, 160),
  };
}

export function planAutoSkill(
  goal: string,
  skills: ManagedSkill[],
  options: PlanAutoSkillOptions = {},
): AutoSkillPlan {
  const trimmed = goal.trim();
  if (!trimmed) {
    return {
      goal: trimmed,
      intent: null,
      match: null,
      suggestion: null,
      status: "no-intent",
      generated: false,
    };
  }

  const intent = detectAutoSkillIntent(trimmed);
  const generatedCount = skills.filter((skill) => skill.autoGenerated).length;
  const maxGenerated = options.maxGenerated ?? 24;

  if (intent) {
    const match = findAutoSkillMatch(trimmed, skills, intent);
    if (match) {
      return {
        goal: trimmed,
        intent,
        match,
        suggestion: null,
        status: "matched",
        generated: false,
      };
    }
    if (generatedCount >= maxGenerated) {
      return {
        goal: trimmed,
        intent,
        match: null,
        suggestion: null,
        status: "limit",
        generated: false,
      };
    }
    const suggestion = buildTemplateSuggestion(trimmed, intent);
    const duplicate = skills.some(
      (skill) => skillSlug(skill) === slugifySkillName(suggestion.name),
    );
    if (duplicate) {
      return {
        goal: trimmed,
        intent,
        match: null,
        suggestion: null,
        status: "duplicate",
        generated: false,
      };
    }
    return {
      goal: trimmed,
      intent,
      match: null,
      suggestion,
      status: "create",
      generated: false,
    };
  }

  if (options.allowGeneric && trimmed.length >= 8) {
    if (generatedCount >= maxGenerated) {
      return {
        goal: trimmed,
        intent: null,
        match: null,
        suggestion: null,
        status: "limit",
        generated: false,
      };
    }
    const suggestion = buildGenericAutoSkill(trimmed);
    const duplicate = skills.some(
      (skill) => skillSlug(skill) === slugifySkillName(suggestion.name),
    );
    return {
      goal: trimmed,
      intent: null,
      match: null,
      suggestion: duplicate ? null : suggestion,
      status: duplicate ? "duplicate" : "generic",
      generated: !duplicate,
    };
  }

  return {
    goal: trimmed,
    intent: null,
    match: null,
    suggestion: null,
    status: "no-intent",
    generated: false,
  };
}
