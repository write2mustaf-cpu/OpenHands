export interface RepositoryFusionCopy {
  title: string;
  subtitle: string;
  openFusion: string;
  baseRepository: string;
  sourceRepository: string;
  baseUrl: string;
  sourceUrl: string;
  baseUrlPlaceholder: string;
  sourceUrlPlaceholder: string;
  baseBranch: string;
  sourceBranch: string;
  branchPlaceholder: string;
  analyze: string;
  analyzing: string;
  reset: string;
  repositoryComparison: string;
  base: string;
  source: string;
  files: string;
  size: string;
  symbols: string;
  languages: string;
  package: string;
  branch: string;
  commit: string;
  features: string;
  selectAll: string;
  clearSelection: string;
  searchFeatures: string;
  noFeatures: string;
  noMatchingFeatures: string;
  conflicts: string;
  conflictFiles: string;
  symbolConflicts: string;
  conflictsOnly: string;
  shared: string;
  filesCount: (count: number) => string;
  showAllFiles: string;
  showLessFiles: string;
  dependencies: string;
  internalDependencies: string;
  preview: string;
  previewing: string;
  changesPreview: string;
  apply: string;
  applying: string;
  overwrite: string;
  overwriteFile: string;
  mergeDependencies: string;
  overwriteVersions: string;
  verify: string;
  applied: string;
  skipped: string;
  backups: string;
  restoreBackup: string;
  restoreAllBackups: string;
  confirmRestoreBackup: string;
  confirmRestoreAllBackups: string;
  backupsRestored: string;
  dependenciesAdded: string;
  verification: string;
  install: string;
  build: string;
  notRun: string;
  gitTitle: string;
  gitStatus: string;
  fetch: string;
  pull: string;
  push: string;
  commitChanges: string;
  commitPlaceholder: string;
  branchName: string;
  createBranch: string;
  mergeBranch: string;
  refreshGit: string;
  noAnalysis: string;
  workspace: string;
  basePath: string;
  error: string;
  stageCloningBase: string;
  stageCloningSource: string;
  stageAnalyzing: string;
  stageReady: string;
  stageApplying: string;
  stageVerifying: string;
  stageDone: string;
  cloudNeedsConversation: string;
  selectAtLeastOne: string;
  gitOutput: string;
  history: string;
  remotes: string;
  branches: string;
  aheadBehind: string;
  diff: string;
  noDiff: string;
  checkoutBranch: string;
  exportReport: string;
  reportExported: string;
  discardChanges: string;
  confirmDiscard: string;
  discarded: string;
  securityNote: string;
}

const en: RepositoryFusionCopy = {
  title: "Repository fusion",
  subtitle:
    "Clone two repositories, compare their structure, and move selected features, engines, and files with dependency-aware analysis.",
  openFusion: "Repository fusion",
  baseRepository: "Base repository",
  sourceRepository: "Source repository",
  baseUrl: "Base repository URL",
  sourceUrl: "Source repository URL",
  baseUrlPlaceholder: "https://github.com/owner/base-repository.git",
  sourceUrlPlaceholder: "https://github.com/owner/source-repository.git",
  baseBranch: "Base branch (optional)",
  sourceBranch: "Source branch (optional)",
  branchPlaceholder: "main",
  analyze: "Clone and analyze",
  analyzing: "Cloning and analyzing…",
  reset: "Reset",
  repositoryComparison: "Repository comparison",
  base: "Base",
  source: "Source",
  files: "Files",
  size: "Size",
  symbols: "Symbols",
  languages: "Languages",
  package: "Package",
  branch: "Branch",
  commit: "Commit",
  features: "Transferable features",
  selectAll: "Select all",
  clearSelection: "Clear",
  searchFeatures: "Search features, files, or symbols",
  noFeatures: "No feature groups were found in the source repository.",
  noMatchingFeatures: "No features match the current search or filter.",
  conflicts: "Conflicts",
  conflictFiles: "Existing files",
  symbolConflicts: "Shared symbols",
  conflictsOnly: "Conflicts only",
  shared: "Shared path",
  filesCount: (count) => `${count} file${count === 1 ? "" : "s"}`,
  showAllFiles: "Show all files",
  showLessFiles: "Show fewer files",
  dependencies: "External dependencies",
  internalDependencies: "Internal dependencies",
  preview: "Preview changes",
  previewing: "Preparing preview…",
  changesPreview: "Changes preview",
  apply: "Apply selected features",
  applying: "Applying features…",
  overwrite: "Overwrite conflicting files (a backup is created)",
  overwriteFile: "Overwrite this file",
  mergeDependencies: "Merge required npm dependencies",
  overwriteVersions: "Use source versions for conflicting dependencies",
  verify: "Install and run the build after applying",
  applied: "Applied files",
  skipped: "Skipped files",
  backups: "Backups",
  restoreBackup: "Restore",
  restoreAllBackups: "Restore all backups",
  confirmRestoreBackup:
    "Restore this file from its backup? Current changes to this file will be lost.",
  confirmRestoreAllBackups:
    "Restore all overwritten files from their backups? Current changes to those files will be lost.",
  backupsRestored: "Backups restored:",
  dependenciesAdded: "Dependencies added",
  verification: "Verification",
  install: "Install",
  build: "Build",
  notRun: "Not run",
  gitTitle: "Base repository Git operations",
  gitStatus: "Repository state",
  fetch: "Fetch",
  pull: "Pull",
  push: "Push",
  commitChanges: "Commit changes",
  commitPlaceholder: "Describe the fused feature",
  branchName: "Branch name",
  createBranch: "Create branch",
  mergeBranch: "Merge branch",
  refreshGit: "Refresh",
  noAnalysis: "Analyze two repositories to begin.",
  workspace: "Workspace",
  basePath: "Base checkout",
  error: "Operation failed",
  stageCloningBase: "Clone base",
  stageCloningSource: "Clone source",
  stageAnalyzing: "Analyze",
  stageReady: "Select features",
  stageApplying: "Apply",
  stageVerifying: "Verify",
  stageDone: "Done",
  cloudNeedsConversation:
    "Open a conversation first so fusion can use its sandbox on this cloud backend.",
  selectAtLeastOne: "Select at least one feature.",
  gitOutput: "Git output",
  history: "Commit history",
  remotes: "Remotes",
  branches: "Branches",
  aheadBehind: "Ahead / behind",
  diff: "Working tree diff",
  noDiff: "No working tree changes.",
  checkoutBranch: "Checkout branch",
  exportReport: "Export report",
  reportExported: "Repository fusion report downloaded.",
  discardChanges: "Discard applied changes",
  confirmDiscard:
    "Discard all changes in the base checkout and restore the last commit?",
  discarded: "The base checkout was restored to the last commit.",
  securityNote:
    "URLs are used only for this operation. Credentials are never written to the fusion report.",
};

const ar: RepositoryFusionCopy = {
  title: "دمج المستودعات",
  subtitle:
    "استنسخ مستودعين، وقارن بنيتهما، وانقل الميزات والمحركات والملفات المحددة مع تحليل ذكي للاعتماديات.",
  openFusion: "دمج المستودعات",
  baseRepository: "المستودع الأساسي",
  sourceRepository: "المستودع المصدر",
  baseUrl: "رابط المستودع الأساسي",
  sourceUrl: "رابط المستودع المصدر",
  baseUrlPlaceholder: "https://github.com/owner/base-repository.git",
  sourceUrlPlaceholder: "https://github.com/owner/source-repository.git",
  baseBranch: "فرع المستودع الأساسي (اختياري)",
  sourceBranch: "فرع المستودع المصدر (اختياري)",
  branchPlaceholder: "main",
  analyze: "استنساخ وتحليل",
  analyzing: "جارٍ الاستنساخ والتحليل…",
  reset: "إعادة تعيين",
  repositoryComparison: "مقارنة المستودعين",
  base: "الأساسي",
  source: "المصدر",
  files: "الملفات",
  size: "الحجم",
  symbols: "الرموز",
  languages: "اللغات",
  package: "الحزمة",
  branch: "الفرع",
  commit: "الإصدار",
  features: "الميزات القابلة للنقل",
  selectAll: "تحديد الكل",
  clearSelection: "مسح",
  searchFeatures: "ابحث في الميزات أو الملفات أو الرموز",
  noFeatures: "لم يتم العثور على مجموعات ميزات في المستودع المصدر.",
  noMatchingFeatures: "لا توجد ميزات تطابق البحث أو عامل التصفية الحالي.",
  conflicts: "التعارضات",
  conflictFiles: "ملفات موجودة",
  symbolConflicts: "رموز مشتركة",
  conflictsOnly: "التعارضات فقط",
  shared: "مسار مشترك",
  filesCount: (count) => `${count} ملف`,
  showAllFiles: "عرض كل الملفات",
  showLessFiles: "عرض ملفات أقل",
  dependencies: "الاعتماديات الخارجية",
  internalDependencies: "الاعتماديات الداخلية",
  preview: "معاينة التغييرات",
  previewing: "جارٍ إعداد المعاينة…",
  changesPreview: "معاينة التغييرات",
  apply: "تطبيق الميزات المحددة",
  applying: "جارٍ تطبيق الميزات…",
  overwrite: "استبدال الملفات المتعارضة (مع إنشاء نسخة احتياطية)",
  overwriteFile: "استبدال هذا الملف",
  mergeDependencies: "دمج اعتماديات npm المطلوبة",
  overwriteVersions: "استخدام إصدارات المصدر عند تعارض الاعتماديات",
  verify: "تثبيت الاعتماديات وتشغيل البناء بعد التطبيق",
  applied: "الملفات المطبقة",
  skipped: "الملفات المتخطاة",
  backups: "النسخ الاحتياطية",
  restoreBackup: "استعادة",
  restoreAllBackups: "استعادة كل النسخ الاحتياطية",
  confirmRestoreBackup:
    "استعادة هذا الملف من نسخته الاحتياطية؟ ستُفقد التغييرات الحالية على هذا الملف.",
  confirmRestoreAllBackups:
    "استعادة كل الملفات المستبدلة من نسخها الاحتياطية؟ ستُفقد التغييرات الحالية على تلك الملفات.",
  backupsRestored: "تمت استعادة النسخ الاحتياطية:",
  dependenciesAdded: "الاعتماديات المضافة",
  verification: "التحقق",
  install: "التثبيت",
  build: "البناء",
  notRun: "لم يُنفذ",
  gitTitle: "عمليات Git للمستودع الأساسي",
  gitStatus: "حالة المستودع",
  fetch: "جلب",
  pull: "سحب",
  push: "دفع",
  commitChanges: "تثبيت التغييرات",
  commitPlaceholder: "وصف الميزة المدمجة",
  branchName: "اسم الفرع",
  createBranch: "إنشاء فرع",
  mergeBranch: "دمج فرع",
  refreshGit: "تحديث",
  noAnalysis: "حلّل مستودعين للبدء.",
  workspace: "مساحة العمل",
  basePath: "مسار المستودع الأساسي",
  error: "فشلت العملية",
  stageCloningBase: "استنساخ الأساسي",
  stageCloningSource: "استنساخ المصدر",
  stageAnalyzing: "التحليل",
  stageReady: "اختيار الميزات",
  stageApplying: "التطبيق",
  stageVerifying: "التحقق",
  stageDone: "اكتمل",
  cloudNeedsConversation:
    "افتح محادثة أولاً حتى تستطيع عملية الدمج استخدام بيئتها على هذا الخادم السحابي.",
  selectAtLeastOne: "حدّد ميزة واحدة على الأقل.",
  gitOutput: "مخرجات Git",
  history: "سجل الالتزامات",
  remotes: "المستودعات البعيدة",
  branches: "الفروع",
  aheadBehind: "المتقدم / المتأخر",
  diff: "فروقات العمل الحالية",
  noDiff: "لا توجد تغييرات محلية.",
  checkoutBranch: "التبديل إلى الفرع",
  exportReport: "تصدير التقرير",
  reportExported: "تم تنزيل تقرير دمج المستودعات.",
  discardChanges: "تراجع عن التغييرات المطبقة",
  confirmDiscard:
    "هل تريد تجاهل جميع التغييرات في المستودع الأساسي والعودة إلى آخر التزام؟",
  discarded: "تمت استعادة المستودع الأساسي إلى آخر التزام.",
  securityNote:
    "تُستخدم الروابط لهذه العملية فقط، ولا تُكتب بيانات الاعتماد في تقرير الدمج.",
};

export function getRepositoryFusionCopy(
  language: string,
): RepositoryFusionCopy {
  return language.toLowerCase().startsWith("ar") ? ar : en;
}
