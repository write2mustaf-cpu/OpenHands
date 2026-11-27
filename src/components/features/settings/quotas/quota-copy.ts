import { useTranslation } from "react-i18next";

export interface QuotaCopy {
  intro: string;
  createTitle: string;
  createDescription: string;
  buildTitle: string;
  buildDescription: string;
  remaining: string;
  used: string;
  of: string;
  reserved: string;
  resetsIn: string;
  resetsAt: string;
  periodHint: string;
  available: string;
  nearLimit: string;
  exhausted: string;
  loading: string;
  rulesTitle: string;
  ruleSuccessful: string;
  ruleSeparate: string;
  ruleBrowsing: string;
  ruleRetry: string;
  ruleStorage: string;
  historyTitle: string;
  sidebarLabel: string;
  historyEmpty: string;
  historyCharged: string;
  historyReleased: string;
  historyReset: string;
  historyCreate: string;
  historyBuild: string;
  historyAll: string;
  exportReport: string;
  refresh: string;
  createNearLimit: (remaining: number) => string;
  buildNearLimit: (remaining: number) => string;
  createLimitReached: string;
  buildLimitReached: string;
  quotaUnavailable: string;
  resetting: string;
}

const EN: QuotaCopy = {
  intro:
    "Daily budgets keep long-running agent work predictable. Only a successful creation or build consumes a quota; browsing, previews, and plan edits are free.",
  createTitle: "Project creations",
  createDescription:
    "A new conversation or project starts with a creation charge. Resuming, opening, and editing an existing project does not.",
  buildTitle: "Build operations",
  buildDescription:
    "Executing a plan consumes one build charge. Failed sends are released automatically.",
  remaining: "Remaining",
  used: "Used",
  of: "of",
  reserved: "in progress",
  resetsIn: "Resets in",
  resetsAt: "Resets at",
  periodHint:
    "The 24-hour window starts with the first charged operation and resets automatically when it ends.",
  available: "Available",
  nearLimit: "Close to the limit",
  exhausted: "Limit reached",
  loading: "Loading quotas…",
  rulesTitle: "How charging works",
  ruleSuccessful:
    "A quota is charged only after the operation is accepted successfully.",
  ruleSeparate:
    "Creations and builds have separate balances and never borrow from each other.",
  ruleBrowsing:
    "Opening pages, browsing tools, previews, and plan edits never consume a quota.",
  ruleRetry:
    "Reservations are idempotent, so retries and technical errors do not charge twice.",
  ruleStorage:
    "Counters are mirrored and signed locally to resist accidental loss and simple tampering.",
  historyTitle: "Recent quota activity",
  sidebarLabel: "Daily quotas",
  historyEmpty: "No quota activity yet.",
  historyCharged: "Charged",
  historyReleased: "Reservation released",
  historyReset: "Daily window reset",
  historyCreate: "Creation",
  historyBuild: "Build",
  historyAll: "All quotas",
  exportReport: "Export usage report",
  refresh: "Refresh",
  createNearLimit: (remaining) =>
    `Only ${remaining} creations left today. The limit resets automatically.`,
  buildNearLimit: (remaining) =>
    `Only ${remaining} builds left today. The limit resets automatically.`,
  createLimitReached:
    "The daily creation limit (10) is reached. It resets automatically.",
  buildLimitReached:
    "The daily build limit (20) is reached. It resets automatically.",
  quotaUnavailable: "Quota counters are unavailable in this browser.",
  resetting: "Resetting…",
};

const AR: QuotaCopy = {
  intro:
    "حدود يومية واضحة تجعل عمل الوكيل قابلاً للتوقع. لا تستهلك الحصة إلا عند نجاح عملية إنشاء أو بناء فعلية، بينما التنقل والمعاينة وتعديل الخطة مجانية.",
  createTitle: "عمليات الإنشاء",
  createDescription:
    "إنشاء محادثة أو مشروع جديد يستهلك حصة إنشاء واحدة. استئناف مشروع قائم أو فتحه أو تعديله لا يستهلك شيئاً.",
  buildTitle: "عمليات البناء",
  buildDescription:
    "تنفيذ الخطة يستهلك حصة بناء واحدة. إذا فشل الإرسال تُعاد الحصة تلقائياً.",
  remaining: "المتبقي",
  used: "المستخدم",
  of: "من",
  reserved: "قيد التنفيذ",
  resetsIn: "تتجدد خلال",
  resetsAt: "تتجدد في",
  periodHint:
    "تبدأ نافذة الـ24 ساعة مع أول عملية محسوبة، وتتجدد تلقائياً عند انتهائها.",
  available: "متاح",
  nearLimit: "قريب من الحد",
  exhausted: "تم استهلاك الحد",
  loading: "جارٍ تحميل الحصص…",
  rulesTitle: "آلية الاحتساب",
  ruleSuccessful: "لا تُخصم الحصة إلا بعد نجاح العملية وقبولها.",
  ruleSeparate:
    "حصص الإنشاء والبناء منفصلة تماماً، ولا تُستهلك إحداهما من الأخرى.",
  ruleBrowsing:
    "فتح الأقسام وتصفح الأدوات والمعاينات وتعديل الخطة لا يستهلك أي حصة.",
  ruleRetry:
    "الحجوزات لا تتكرر، لذا إعادة المحاولة والأخطاء التقنية لا تخصم مرتين.",
  ruleStorage:
    "العدادات منسوخة وموقعة محلياً للحماية من الفقدان والتلاعب البسيط.",
  historyTitle: "أحدث عمليات الحصص",
  sidebarLabel: "الحصص اليومية",
  historyEmpty: "لا توجد عمليات حصص بعد.",
  historyCharged: "تم الخصم",
  historyReleased: "تم إرجاع الحجز",
  historyReset: "تم تجديد النافذة اليومية",
  historyCreate: "إنشاء",
  historyBuild: "بناء",
  historyAll: "كل الحصص",
  exportReport: "تصدير تقرير الاستخدام",
  refresh: "تحديث",
  createNearLimit: (remaining) =>
    `تبقى ${remaining} عمليات إنشاء اليوم فقط. سيتجدد الحد تلقائياً.`,
  buildNearLimit: (remaining) =>
    `تبقى ${remaining} عمليات بناء اليوم فقط. سيتجدد الحد تلقائياً.`,
  createLimitReached: "تم الوصول إلى الحد اليومي للإنشاء (10). سيتجدد تلقائياً.",
  buildLimitReached: "تم الوصول إلى الحد اليومي للبناء (20). سيتجدد تلقائياً.",
  quotaUnavailable: "عدادات الحصص غير متاحة في هذا المتصفح.",
  resetting: "جارٍ التجديد…",
};

export function useQuotaCopy(): QuotaCopy {
  const { i18n } = useTranslation();
  return i18n?.language?.toLowerCase().startsWith("ar") ? AR : EN;
}
