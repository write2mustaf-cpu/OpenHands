import { useTranslation } from "react-i18next";

/**
 * The Telegram integration is a new local-only surface with a deliberately
 * bilingual UI: Arabic is fully translated, and every other locale falls back
 * to English. The bot itself uses the same two languages.
 */
export interface TelegramCopy {
  intro: string;
  localOnlyTitle: string;
  localOnlyBody: string;
  mobileTitle: string;
  mobileHint: string;
  mobileTokenLabel: string;
  mobileTokenHelp: string;
  mobileStart: string;
  mobileStop: string;
  mobileTest: string;
  mobileClear: string;
  mobileStarting: string;
  mobileRunning: string;
  mobileStopped: string;
  mobileReceived: string;
  mobileLastMessage: string;
  mobileConversation: string;
  mobileOpenConversation: string;
  mobileCommandsHint: string;
  mobileNoMessages: string;
  mobileTokenSaved: string;
  mobileTokenRequired: string;
  mobileTokenInvalid: string;
  mobileStartOk: string;
  mobileStopOk: string;
  mobileCleared: string;
  mobileCreateFailed: string;
  mobileConversationCreated: string;
  mobileForegroundHint: string;
  mobileBot: string;
  statusConnected: string;
  statusConnecting: string;
  statusDisconnected: string;
  statusError: string;
  statusNotConfigured: string;
  openBot: string;
  disconnect: string;
  connect: string;
  uptime: string;
  activeTasks: string;
  queuedTasks: string;
  users: string;
  openAccessUsers: string;
  model: string;
  connectionTitle: string;
  connectionHint: string;
  tokenLabel: string;
  tokenPlaceholder: string;
  tokenHelp: string;
  tokenSavedAt: string;
  botFather: string;
  testConnection: string;
  saveAndConnect: string;
  removeToken: string;
  tokenRequired: string;
  tokenInvalid: string;
  testOk: string;
  testFailed: string;
  saved: string;
  removed: string;
  connected: string;
  disconnected: string;
  accessTitle: string;
  accessHint: string;
  adminIds: string;
  adminIdsHint: string;
  allowedIds: string;
  allowedIdsHint: string;
  openAccess: string;
  openAccessWarning: string;
  saveAccess: string;
  pairingTitle: string;
  pairingHint: string;
  pairingRole: string;
  roleUser: string;
  roleAdmin: string;
  generateCode: string;
  pairingCode: string;
  pairingExpires: string;
  copyCode: string;
  copied: string;
  runtimeTitle: string;
  runtimeHint: string;
  workspaceLabel: string;
  workspaceHint: string;
  maxConcurrent: string;
  maxConcurrentHint: string;
  taskTimeout: string;
  taskTimeoutHint: string;
  languageLabel: string;
  languageAuto: string;
  languageArabic: string;
  languageEnglish: string;
  autoStart: string;
  saveRuntime: string;
  tasksTitle: string;
  tasksHint: string;
  noTasks: string;
  refresh: string;
  cancel: string;
  retry: string;
  openConversation: string;
  queuePosition: string;
  taskUser: string;
  statusQueued: string;
  statusRunning: string;
  statusCompleted: string;
  statusFailed: string;
  statusCancelled: string;
  statusInterrupted: string;
  activityTitle: string;
  activityHint: string;
  noActivity: string;
  supportTitle: string;
  supportHint: string;
  channel: string;
  group: string;
  facebook: string;
  shamCash: string;
  email: string;
  copy: string;
  securityTitle: string;
  securityBody: string;
  loadFailed: string;
  retryLoad: string;
  saving: string;
  testing: string;
  configSaved: string;
  taskCancelled: string;
  taskRetried: string;
  actionFailed: string;
  timeout: string;
  unreachable: string;
  idHint: string;
  noModel: string;
}

const en: TelegramCopy = {
  intro:
    "Run OpenHands Agent Canvas from Telegram. Send a task in natural language, follow live progress, cancel or retry work, and receive the agent's files and results in the chat.",
  localOnlyTitle: "Telegram bot needs a local backend",
  localOnlyBody:
    "The bot runs as a local sidecar next to the Agent Server. Switch to a Local backend in Settings → Runtime to use it.",
  mobileTitle: "Telegram receiver on this device",
  mobileHint:
    "Connect this app directly to Telegram. Each chat keeps one Agent Canvas conversation, so follow-up messages continue the same task and replies from the app are mirrored back to Telegram. Use /new for a fresh conversation.",
  mobileTokenLabel: "Telegram bot token",
  mobileTokenHelp:
    "Stored on this device only. Create or rotate the bot with @BotFather.",
  mobileStart: "Start receiver",
  mobileStop: "Stop receiver",
  mobileTest: "Test token",
  mobileClear: "Remove token",
  mobileStarting: "Starting…",
  mobileRunning: "Receiver running",
  mobileStopped: "Receiver stopped",
  mobileReceived: "Messages received",
  mobileLastMessage: "Last message",
  mobileConversation: "Current conversation",
  mobileOpenConversation: "Open in app",
  mobileCommandsHint:
    "Commands: /new, /current, /conversations, /switch, /continue, /retry, /stop, /status, /title, /files, /file, /ls, /read, /git, /diff, /verbose",
  mobileNoMessages: "No messages yet. Send a message to your bot.",
  mobileTokenSaved: "Token saved on this device.",
  mobileTokenRequired: "Enter a bot token first.",
  mobileTokenInvalid: "That does not look like a Telegram bot token.",
  mobileStartOk:
    "Receiver started. Send any task; follow-up messages continue the same conversation. Use /new to start fresh.",
  mobileStopOk: "Receiver stopped.",
  mobileCleared: "Token removed from this device.",
  mobileCreateFailed: "Could not create a conversation: {error}",
  mobileConversationCreated: "Conversation created: {id}",
  mobileForegroundHint:
    "Keep the app open; Android may pause polling in the background.",
  mobileBot: "Bot",
  statusConnected: "Connected",
  statusConnecting: "Connecting",
  statusDisconnected: "Disconnected",
  statusError: "Connection error",
  statusNotConfigured: "Not configured",
  openBot: "Open bot",
  disconnect: "Disconnect",
  connect: "Connect",
  uptime: "Uptime",
  activeTasks: "Active",
  queuedTasks: "Queued",
  users: "Users",
  openAccessUsers: "Open",
  model: "Model",
  connectionTitle: "Bot token",
  connectionHint:
    "Create a bot with @BotFather, copy its token, and paste it here. The token is encrypted at rest and never returned to the browser.",
  tokenLabel: "Telegram bot token",
  tokenPlaceholder: "123456789:AA…",
  tokenHelp:
    "Only the bot owner needs the token. Rotate it with /revoke in @BotFather if it leaks.",
  tokenSavedAt: "Token saved",
  botFather: "Open @BotFather",
  testConnection: "Test connection",
  saveAndConnect: "Save & connect",
  removeToken: "Remove token",
  tokenRequired: "Enter a bot token first.",
  tokenInvalid: "That does not look like a Telegram bot token.",
  testOk: "Telegram accepted the token.",
  testFailed: "Telegram rejected the token or is unreachable.",
  saved: "Token saved and bot connected.",
  removed: "Token removed.",
  connected: "Bot connected.",
  disconnected: "Bot disconnected.",
  accessTitle: "Access control",
  accessHint:
    "Only listed Telegram users can create tasks. Admins can also allow or deny users from the chat with /allow and /deny.",
  adminIds: "Admin Telegram IDs",
  adminIdsHint: "Comma-separated numeric IDs.",
  allowedIds: "Allowed Telegram IDs",
  allowedIdsHint: "Comma-separated numeric IDs.",
  openAccess: "Allow anyone who finds the bot",
  openAccessWarning:
    "Open access lets any Telegram user create tasks on this machine. Keep it off unless you understand the risk.",
  saveAccess: "Save access",
  pairingTitle: "Pairing code",
  pairingHint:
    "Send /pair CODE to the bot from the user's Telegram account. Codes are single-use and expire.",
  pairingRole: "Role",
  roleUser: "User",
  roleAdmin: "Admin",
  generateCode: "Generate code",
  pairingCode: "Pairing code",
  pairingExpires: "Expires",
  copyCode: "Copy code",
  copied: "Copied",
  runtimeTitle: "Task runtime",
  runtimeHint:
    "These defaults apply to every new Telegram task. The Agent Server must have an LLM profile configured.",
  workspaceLabel: "Default workspace",
  workspaceHint:
    "Absolute path on the machine running Agent Canvas. Leave empty for a separate folder per task.",
  maxConcurrent: "Concurrent tasks",
  maxConcurrentHint: "1–5. Each Telegram chat runs one task at a time.",
  taskTimeout: "Timeout (minutes)",
  taskTimeoutHint: "5–240 minutes. The task is interrupted at the limit.",
  languageLabel: "Bot language",
  languageAuto: "Auto (Telegram language)",
  languageArabic: "Arabic",
  languageEnglish: "English",
  autoStart: "Connect automatically when the stack starts",
  saveRuntime: "Save runtime",
  tasksTitle: "Recent tasks",
  tasksHint: "Tasks created from Telegram, newest first.",
  noTasks: "No Telegram tasks yet. Send /new from the bot to start one.",
  refresh: "Refresh",
  cancel: "Cancel",
  retry: "Retry",
  openConversation: "Open conversation",
  queuePosition: "Queue position",
  taskUser: "User",
  statusQueued: "Queued",
  statusRunning: "Running",
  statusCompleted: "Completed",
  statusFailed: "Failed",
  statusCancelled: "Cancelled",
  statusInterrupted: "Interrupted",
  activityTitle: "Live activity",
  activityHint: "Recent bot events with credentials redacted.",
  noActivity: "No activity yet.",
  supportTitle: "Support & community",
  supportHint:
    "Get help, follow updates, or support the project. The same links are available inside the bot with /support.",
  channel: "Telegram channel",
  group: "Support group",
  facebook: "Facebook page",
  shamCash: "Sham Cash ID",
  email: "Support email",
  copy: "Copy",
  securityTitle: "Security",
  securityBody:
    "The token is encrypted with the stack secret and never logged. Task files are filtered to exclude .env, keys, certificates, and credential files. The bot only binds to loopback and every control route requires the session key.",
  loadFailed: "Could not load the Telegram bot state.",
  retryLoad: "Try again",
  saving: "Saving…",
  testing: "Testing…",
  configSaved: "Settings saved.",
  taskCancelled: "Task cancelled.",
  taskRetried: "Task retried.",
  actionFailed: "The action failed.",
  timeout: "The Telegram service did not respond in time. Try again.",
  unreachable: "Could not reach the Telegram service. Check the local stack.",
  idHint:
    "Each user can get their numeric ID by sending /id to the bot before pairing.",
  noModel: "Not configured",
};

const ar: TelegramCopy = {
  intro:
    "شغّل OpenHands Agent Canvas من Telegram. أرسل المهمة بلغة طبيعية، تابع التقدم لحظياً، أوقف المهمة أو أعدها، واستلم ملفات الوكيل ونتائجه داخل المحادثة.",
  localOnlyTitle: "بوت Telegram يحتاج إلى خادم محلي",
  localOnlyBody:
    "يعمل البوت كخدمة محلية بجانب خادم الوكيل. بدّل إلى خادم محلي من الإعدادات ← بيئة التشغيل لاستخدامه.",
  mobileTitle: "مستقبل Telegram على هذا الجهاز",
  mobileHint:
    "اربط التطبيق مباشرة بـ Telegram. تحتفظ كل دردشة بمحادثة واحدة في Agent Canvas، لذا تُكمل الرسائل التالية نفس المهمة وتظهر ردود التطبيق في Telegram. استخدم /new لبدء محادثة جديدة.",
  mobileTokenLabel: "رمز بوت Telegram",
  mobileTokenHelp:
    "يُحفظ على هذا الجهاز فقط. أنشئ البوت أو جدّد رمزه عبر @BotFather.",
  mobileStart: "تشغيل المستقبل",
  mobileStop: "إيقاف المستقبل",
  mobileTest: "اختبار الرمز",
  mobileClear: "حذف الرمز",
  mobileStarting: "جارٍ التشغيل…",
  mobileRunning: "المستقبل يعمل",
  mobileStopped: "المستقبل متوقف",
  mobileReceived: "الرسائل المستلمة",
  mobileLastMessage: "آخر رسالة",
  mobileConversation: "المحادثة الحالية",
  mobileOpenConversation: "فتح في التطبيق",
  mobileCommandsHint:
    "الأوامر: /new، /current، /conversations، /switch، /continue، /retry، /stop، /status، /title، /files، /file، /ls، /read، /git، /diff، /verbose. عربي: /جديد /الحالية /استكمال /إعادة /إيقاف /ملفات /حالة /مساعدة",
  mobileNoMessages: "لا توجد رسائل بعد. أرسل رسالة إلى بوتك.",
  mobileTokenSaved: "حُفظ الرمز على هذا الجهاز.",
  mobileTokenRequired: "أدخل رمز البوت أولاً.",
  mobileTokenInvalid: "هذا لا يبدو رمز بوت Telegram صالحاً.",
  mobileStartOk:
    "تم تشغيل المستقبل. أرسل أي مهمة؛ تُكمل الرسائل التالية نفس المحادثة. استخدم /new للبدء من جديد.",
  mobileStopOk: "تم إيقاف المستقبل.",
  mobileCleared: "حُذف الرمز من هذا الجهاز.",
  mobileCreateFailed: "تعذر إنشاء المحادثة: {error}",
  mobileConversationCreated: "تم إنشاء المحادثة: {id}",
  mobileForegroundHint:
    "أبقِ التطبيق مفتوحاً؛ قد يوقف Android الاستقبال في الخلفية.",
  mobileBot: "البوت",
  statusConnected: "متصل",
  statusConnecting: "جارٍ الاتصال",
  statusDisconnected: "غير متصل",
  statusError: "خطأ في الاتصال",
  statusNotConfigured: "غير مُعد",
  openBot: "فتح البوت",
  disconnect: "قطع الاتصال",
  connect: "اتصال",
  uptime: "مدة التشغيل",
  activeTasks: "نشطة",
  queuedTasks: "في الانتظار",
  users: "المستخدمون",
  openAccessUsers: "مفتوح",
  model: "النموذج",
  connectionTitle: "رمز البوت",
  connectionHint:
    "أنشئ بوتاً عبر @BotFather وانسخ رمزه ثم الصقه هنا. يُشفّر الرمز عند الحفظ ولا يُعاد إلى المتصفح أبداً.",
  tokenLabel: "رمز بوت Telegram",
  tokenPlaceholder: "123456789:AA…",
  tokenHelp:
    "صاحب البوت فقط يحتاج الرمز. استخدم /revoke في @BotFather إذا تسرب الرمز.",
  tokenSavedAt: "حُفظ الرمز",
  botFather: "فتح @BotFather",
  testConnection: "اختبار الاتصال",
  saveAndConnect: "حفظ واتصال",
  removeToken: "حذف الرمز",
  tokenRequired: "أدخل رمز البوت أولاً.",
  tokenInvalid: "هذا لا يبدو رمز بوت Telegram صالحاً.",
  testOk: "قبل Telegram الرمز.",
  testFailed: "رفض Telegram الرمز أو تعذر الوصول إليه.",
  saved: "حُفظ الرمز واتصل البوت.",
  removed: "حُذف الرمز.",
  connected: "تم اتصال البوت.",
  disconnected: "تم قطع اتصال البوت.",
  accessTitle: "التحكم بالوصول",
  accessHint:
    "المستخدمون المدرجون فقط يستطيعون إنشاء المهام. يمكن للمديرين أيضاً السماح أو المنع من المحادثة عبر /allow و/deny.",
  adminIds: "معرّفات Telegram للمديرين",
  adminIdsHint: "أرقام مفصولة بفواصل.",
  allowedIds: "معرّفات Telegram المسموح لها",
  allowedIdsHint: "أرقام مفصولة بفواصل.",
  openAccess: "السماح لأي شخص يجد البوت",
  openAccessWarning:
    "الوصول المفتوح يسمح لأي مستخدم Telegram بإنشاء مهام على هذا الجهاز. أبقِه مغلقاً إلا إذا كنت تفهم المخاطر.",
  saveAccess: "حفظ الوصول",
  pairingTitle: "رمز الاقتران",
  pairingHint:
    "أرسل /pair الرمز إلى البوت من حساب Telegram الخاص بالمستخدم. الرموز تُستخدم مرة واحدة وتنتهي صلاحيتها.",
  pairingRole: "الدور",
  roleUser: "مستخدم",
  roleAdmin: "مدير",
  generateCode: "إنشاء رمز",
  pairingCode: "رمز الاقتران",
  pairingExpires: "ينتهي",
  copyCode: "نسخ الرمز",
  copied: "تم النسخ",
  runtimeTitle: "بيئة تنفيذ المهام",
  runtimeHint:
    "تُطبق هذه الإعدادات على كل مهمة جديدة من Telegram. يجب أن يكون لدى خادم الوكيل ملف LLM مُعد.",
  workspaceLabel: "مساحة العمل الافتراضية",
  workspaceHint:
    "مسار مطلق على الجهاز الذي يشغّل Agent Canvas. اتركه فارغاً لمجلد مستقل لكل مهمة.",
  maxConcurrent: "المهام المتزامنة",
  maxConcurrentHint:
    "من 1 إلى 5. كل محادثة Telegram تنفذ مهمة واحدة في كل مرة.",
  taskTimeout: "المهلة (دقائق)",
  taskTimeoutHint: "من 5 إلى 240 دقيقة. تُوقف المهمة عند الحد.",
  languageLabel: "لغة البوت",
  languageAuto: "تلقائي (لغة Telegram)",
  languageArabic: "العربية",
  languageEnglish: "الإنجليزية",
  autoStart: "الاتصال تلقائياً عند بدء التشغيل",
  saveRuntime: "حفظ الإعدادات",
  tasksTitle: "المهام الأخيرة",
  tasksHint: "المهام المنشأة من Telegram، الأحدث أولاً.",
  noTasks: "لا توجد مهام Telegram بعد. أرسل /new من البوت لبدء مهمة.",
  refresh: "تحديث",
  cancel: "إيقاف",
  retry: "إعادة",
  openConversation: "فتح المحادثة",
  queuePosition: "موقع الانتظار",
  taskUser: "المستخدم",
  statusQueued: "في الانتظار",
  statusRunning: "قيد التنفيذ",
  statusCompleted: "مكتملة",
  statusFailed: "فشلت",
  statusCancelled: "أُوقفت",
  statusInterrupted: "توقفت",
  activityTitle: "النشاط المباشر",
  activityHint: "أحدث أحداث البوت مع إخفاء البيانات الحساسة.",
  noActivity: "لا يوجد نشاط بعد.",
  supportTitle: "الدعم والمجتمع",
  supportHint:
    "احصل على المساعدة، تابع التحديثات، أو ادعم المشروع. نفس الروابط متاحة داخل البوت عبر /support.",
  channel: "قناة Telegram",
  group: "مجموعة الدعم",
  facebook: "صفحة Facebook",
  shamCash: "معرّف شام كاش",
  email: "بريد الدعم",
  copy: "نسخ",
  securityTitle: "الأمان",
  securityBody:
    "يُشفّر الرمز بمفتاح المنصة ولا يُسجل في السجلات. تُستثنى ملفات المهام الحساسة مثل .env والمفاتيح والشهادات وملفات الاعتماد. يستمع البوت على الواجهة المحلية فقط وكل مسار تحكم يتطلب مفتاح الجلسة.",
  loadFailed: "تعذر تحميل حالة بوت Telegram.",
  retryLoad: "إعادة المحاولة",
  saving: "جارٍ الحفظ…",
  testing: "جارٍ الاختبار…",
  configSaved: "حُفظت الإعدادات.",
  taskCancelled: "أُوقفت المهمة.",
  taskRetried: "أُعيدت المهمة.",
  actionFailed: "فشل الإجراء.",
  timeout: "لم تستجب خدمة Telegram في الوقت المحدد. حاول مرة أخرى.",
  unreachable: "تعذر الوصول إلى خدمة Telegram. تحقق من تشغيل المنصة المحلية.",
  idHint: "يحصل كل مستخدم على معرّفه الرقمي بإرسال /id إلى البوت قبل الاقتران.",
  noModel: "غير مُعد",
};

export function getTelegramCopy(language: string | undefined): TelegramCopy {
  return String(language ?? "")
    .toLowerCase()
    .startsWith("ar")
    ? ar
    : en;
}

export function useTelegramCopy(): TelegramCopy {
  const { i18n } = useTranslation();
  return getTelegramCopy(i18n.language);
}

export function formatTemplate(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key) =>
    values[key] === undefined ? "" : String(values[key]),
  );
}
