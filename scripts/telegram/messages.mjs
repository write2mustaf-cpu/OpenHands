import { MAX_TELEGRAM_TEXT, SUPPORT, TASK_STATUS } from "./constants.mjs";

const COPY = {
  en: {
    welcome:
      "Welcome, <b>{name}</b>!\nI run <b>OpenHands Agent Canvas</b> tasks from Telegram.\nSend a task description, or use /new. I can create projects, edit files, run commands, and send results back.",
    welcomeUnknown:
      "Welcome, <b>{name}</b>!\nYour Telegram ID is <code>{id}</code>.\nThis bot is locked. Open Agent Canvas → Settings → Telegram Bot, add this ID as an admin, or send a pairing code with /pair.",
    help:
      "Commands\n/start — welcome\n/new &lt;task&gt; — start a task\n/tasks — recent tasks\n/status — bot status\n/cancel [id] — stop a task\n/retry &lt;id&gt; — retry a task\n/id — show your Telegram ID\n/lang ar|en — language\n/support — support links\n\nSend plain text to continue the active task.",
    helpAdmin:
      "\n\nAdmin\n/allow &lt;id&gt; — allow a user\n/deny &lt;id&gt; — revoke a user\n/stats — usage\n/broadcast &lt;text&gt; — message allowed users",
    id: "Your Telegram ID: <code>{id}</code>\nRole: <b>{role}</b>",
    whoami:
      "👤 <b>{name}</b>\n🆔 <code>{id}</code>\n🔐 Role: <b>{role}</b>\n🌐 Language: <b>{language}</b>",
    status:
      "🤖 <b>Telegram Bot</b>\nStatus: {connection}\nBot: {bot}\nUptime: <b>{uptime}</b>\nActive tasks: <b>{active}</b>\nQueued: <b>{queued}</b>\nUsers: <b>{users}</b>\nModel: <b>{model}</b>",
    tasks: "📋 <b>Recent tasks</b>",
    noTasks: "No tasks yet. Send a task description or use /new.",
    taskCreated: "✅ Task <b>#{id}</b> created.",
    taskQueued:
      "⏳ Task <b>#{id}</b> is queued at position <b>{position}</b>. I will send the result here.",
    taskRunning: "🟢 Task <b>#{id}</b> is running.",
    taskCompleted: "✅ Task <b>#{id}</b> completed in <b>{duration}</b>.",
    taskFailed: "❌ Task <b>#{id}</b> failed.\n<code>{error}</code>",
    taskCancelled: "⏹️ Task <b>#{id}</b> cancelled.",
    taskInterrupted: "⚠️ Task <b>#{id}</b> was interrupted by a restart.",
    newPrompt:
      "📝 Send the task description in your next message.\nYou can include files by uploading them to the workspace, or describe the project you want.",
    followUp: "↩️ Continuing task <b>#{id}</b>.",
    stopping: "Stopping task <b>#{id}</b>…",
    retrying: "Retrying task <b>#{id}</b> as <b>#{newId}</b>…",
    support:
      "💬 <b>Support & community</b>\nChannel: {channel}\nSupport group: {group}\nFacebook: {facebook}\nSham Cash: <code>{shamCash}</code>\nEmail: {email}",
    shamCash:
      "💳 <b>Sham Cash support</b>\n<code>{id}</code>\nTap the ID above to copy it. Donations are optional.",
    channel: "📢 Telegram channel: {url}",
    group: "💬 Technical support group: {url}",
    facebook: "📘 Facebook page: {url}",
    pairSuccess: "✅ Pairing complete. Your role is now <b>{role}</b>.",
    pairInvalid: "❌ The pairing code is invalid or expired.",
    denied:
      "🔒 You are not authorized yet.\nYour Telegram ID is <code>{id}</code>.\nOpen Agent Canvas → Settings → Telegram Bot and add it, or use a pairing code.",
    adminOnly: "🔒 This command is for administrators.",
    allowSuccess: "✅ User <code>{id}</code> is allowed.",
    denySuccess: "✅ User <code>{id}</code> was removed.",
    rateLimited: "⏳ Too many requests. Try again in {seconds}s.",
    botOffline: "The bot is not connected. Open Agent Canvas → Settings → Telegram Bot.",
    workspace: "📁 Workspace: <code>{path}</code>",
    broadcastSent: "📣 Broadcast sent to {count} users.",
    unknownCommand: "Unknown command. Use /help.",
    languageSet: "🌐 Language set to <b>{language}</b>.",
    timeout: "⏱️ Task <b>#{id}</b> exceeded the time limit and was stopped.",
    agentUnavailable:
      "⚠️ The Agent Server is not ready or has no model configured. Open Agent Canvas → Settings → LLM, then try again.",
    noModel: "not configured",
    connectionOk: "Telegram connection OK: @{username}",
    connectionFailed: "Telegram connection failed: {error}",
    tokenInvalid: "That does not look like a Telegram bot token.",
    alreadyRunning: "The bot is already connected.",
    filesSent: "📎 Sent {count} file(s) from the task workspace.",
    openApp: "Open Agent Canvas",
    newTask: "➕ New task",
    tasksButton: "📋 Tasks",
    statusButton: "📊 Status",
    supportButton: "💬 Support",
    channelButton: "📢 Channel",
    groupButton: "👥 Support group",
    facebookButton: "📘 Facebook",
    shamCashButton: "💳 Sham Cash",
    refreshButton: "🔄 Refresh",
    cancelButton: "⏹️ Stop",
    retryButton: "🔄 Retry",
    viewButton: "🌐 Conversation",
    languageButton: "🌐 Language",
    taskLabel: "Task",
    statusLabel: "Status",
    lastAction: "Last action",
    durationLabel: "Duration",
    noAction: "starting…",
    queuedPosition: "Queue position: {position}",
    completedIn: "Completed in {duration}",
    failedIn: "Failed after {duration}",
    filesCount: "{count} file(s)",
    taskNotFound: "Task not found.",
    nothingToCancel: "There is no active task to stop.",
    nothingToRetry: "There is no failed task to retry.",
    interruptedNotice:
      "♻️ The bot restarted and resumed your queued tasks. Running tasks were marked interrupted; use /retry to continue one.",
    commands: [
      ["start", "Welcome and quick actions"],
      ["new", "Start a new task"],
      ["tasks", "Recent tasks"],
      ["status", "Bot and Agent Server status"],
      ["cancel", "Stop a task"],
      ["retry", "Retry a task"],
      ["id", "Show your Telegram ID"],
      ["lang", "Change language (ar/en)"],
      ["support", "Support links"],
      ["help", "Command help"],
    ],
  },
  ar: {
    welcome:
      "أهلاً <b>{name}</b>!\nأنا مساعد <b>OpenHands Agent Canvas</b> عبر Telegram.\nأرسل وصف المهمة، أو استخدم /new. أستطيع إنشاء المشاريع وتعديل الملفات وتشغيل الأوامر وإرسال النتائج.",
    welcomeUnknown:
      "أهلاً <b>{name}</b>!\nمعرّف Telegram الخاص بك هو <code>{id}</code>.\nالبوت مقفل حالياً. افتح Agent Canvas ← الإعدادات ← بوت Telegram وأضف هذا المعرّف كمدير، أو أرسل رمز الاقتران عبر /pair.",
    help:
      "الأوامر\n/start — الترحيب\n/new &lt;المهمة&gt; — بدء مهمة\n/tasks — المهام الأخيرة\n/status — حالة البوت\n/cancel [المعرّف] — إيقاف مهمة\n/retry &lt;المعرّف&gt; — إعادة مهمة\n/id — عرض معرّف Telegram\n/lang ar|en — اللغة\n/support — روابط الدعم\n\nأرسل نصاً عادياً لمتابعة المهمة النشطة.",
    helpAdmin:
      "\n\nللمدير\n/allow &lt;المعرّف&gt; — السماح لمستخدم\n/deny &lt;المعرّف&gt; — إلغاء مستخدم\n/stats — الإحصاءات\n/broadcast &lt;النص&gt; — رسالة للمستخدمين المسموح لهم",
    id: "معرّف Telegram الخاص بك: <code>{id}</code>\nالدور: <b>{role}</b>",
    whoami:
      "👤 <b>{name}</b>\n🆔 <code>{id}</code>\n🔐 الدور: <b>{role}</b>\n🌐 اللغة: <b>{language}</b>",
    status:
      "🤖 <b>بوت Telegram</b>\nالحالة: {connection}\nالبوت: {bot}\nمدة التشغيل: <b>{uptime}</b>\nالمهام النشطة: <b>{active}</b>\nفي الانتظار: <b>{queued}</b>\nالمستخدمون: <b>{users}</b>\nالنموذج: <b>{model}</b>",
    tasks: "📋 <b>المهام الأخيرة</b>",
    noTasks: "لا توجد مهام بعد. أرسل وصف المهمة أو استخدم /new.",
    taskCreated: "✅ أُنشئت المهمة <b>#{id}</b>.",
    taskQueued:
      "⏳ المهمة <b>#{id}</b> في الانتظار بالموقع <b>{position}</b>. سأرسل النتيجة هنا.",
    taskRunning: "🟢 المهمة <b>#{id}</b> قيد التنفيذ.",
    taskCompleted: "✅ اكتملت المهمة <b>#{id}</b> خلال <b>{duration}</b>.",
    taskFailed: "❌ فشلت المهمة <b>#{id}</b>.\n<code>{error}</code>",
    taskCancelled: "⏹️ أُوقفت المهمة <b>#{id}</b>.",
    taskInterrupted: "⚠️ توقفت المهمة <b>#{id}</b> بسبب إعادة تشغيل البوت.",
    newPrompt:
      "📝 أرسل وصف المهمة في رسالتك التالية.\nيمكنك رفع الملفات إلى مساحة العمل أو وصف المشروع الذي تريده.",
    followUp: "↩️ متابعة المهمة <b>#{id}</b>.",
    stopping: "جارٍ إيقاف المهمة <b>#{id}</b>…",
    retrying: "جارٍ إعادة المهمة <b>#{id}</b> بالمعرّف <b>#{newId}</b>…",
    support:
      "💬 <b>الدعم والمجتمع</b>\nالقناة: {channel}\nمجموعة الدعم: {group}\nفيسبوك: {facebook}\nشام كاش: <code>{shamCash}</code>\nالبريد: {email}",
    shamCash:
      "💳 <b>الدعم عبر شام كاش</b>\n<code>{id}</code>\nاضغط على المعرّف أعلاه لنسخه. التبرع اختياري.",
    channel: "📢 قناة Telegram: {url}",
    group: "💬 مجموعة الدعم الفني: {url}",
    facebook: "📘 صفحة Facebook: {url}",
    pairSuccess: "✅ تم الاقتران. دورك الآن <b>{role}</b>.",
    pairInvalid: "❌ رمز الاقتران غير صالح أو منتهي.",
    denied:
      "🔒 لم تُصرّح لك بعد.\nمعرّف Telegram الخاص بك هو <code>{id}</code>.\nافتح Agent Canvas ← الإعدادات ← بوت Telegram وأضفه، أو استخدم رمز اقتران.",
    adminOnly: "🔒 هذا الأمر للمديرين فقط.",
    allowSuccess: "✅ تم السماح للمستخدم <code>{id}</code>.",
    denySuccess: "✅ تمت إزالة المستخدم <code>{id}</code>.",
    rateLimited: "⏳ طلبات كثيرة. أعد المحاولة بعد {seconds} ثانية.",
    botOffline: "البوت غير متصل. افتح Agent Canvas ← الإعدادات ← بوت Telegram.",
    workspace: "📁 مساحة العمل: <code>{path}</code>",
    broadcastSent: "📣 أُرسلت الرسالة إلى {count} مستخدم.",
    unknownCommand: "أمر غير معروف. استخدم /help.",
    languageSet: "🌐 تم تعيين اللغة إلى <b>{language}</b>.",
    timeout: "⏱️ تجاوزت المهمة <b>#{id}</b> الحد الزمني وأُوقفت.",
    agentUnavailable:
      "⚠️ خادم الوكيل غير جاهز أو لا يوجد نموذج مُعد. افتح Agent Canvas ← الإعدادات ← LLM ثم أعد المحاولة.",
    noModel: "غير مُعد",
    connectionOk: "اتصال Telegram ناجح: @{username}",
    connectionFailed: "فشل اتصال Telegram: {error}",
    tokenInvalid: "هذا لا يبدو رمز بوت Telegram صالحاً.",
    alreadyRunning: "البوت متصل بالفعل.",
    filesSent: "📎 أُرسل {count} ملف من مساحة عمل المهمة.",
    openApp: "فتح Agent Canvas",
    newTask: "➕ مهمة جديدة",
    tasksButton: "📋 المهام",
    statusButton: "📊 الحالة",
    supportButton: "💬 الدعم",
    channelButton: "📢 القناة",
    groupButton: "👥 مجموعة الدعم",
    facebookButton: "📘 فيسبوك",
    shamCashButton: "💳 شام كاش",
    refreshButton: "🔄 تحديث",
    cancelButton: "⏹️ إيقاف",
    retryButton: "🔄 إعادة",
    viewButton: "🌐 المحادثة",
    languageButton: "🌐 اللغة",
    taskLabel: "المهمة",
    statusLabel: "الحالة",
    lastAction: "آخر إجراء",
    durationLabel: "المدة",
    noAction: "جارٍ البدء…",
    queuedPosition: "موقع الانتظار: {position}",
    completedIn: "اكتملت خلال {duration}",
    failedIn: "فشلت بعد {duration}",
    filesCount: "{count} ملف",
    taskNotFound: "المهمة غير موجودة.",
    nothingToCancel: "لا توجد مهمة نشطة لإيقافها.",
    nothingToRetry: "لا توجد مهمة فاشلة لإعادة محاولتها.",
    interruptedNotice:
      "♻️ أُعيد تشغيل البوت واستعاد المهام المنتظرة. المهام التي كانت تعمل تم تعليمها كمتوقفة؛ استخدم /retry للمتابعة.",
    commands: [
      ["start", "الترحيب والإجراءات السريعة"],
      ["new", "بدء مهمة جديدة"],
      ["tasks", "المهام الأخيرة"],
      ["status", "حالة البوت وخادم الوكيل"],
      ["cancel", "إيقاف مهمة"],
      ["retry", "إعادة مهمة"],
      ["id", "عرض معرّف Telegram"],
      ["lang", "تغيير اللغة (ar/en)"],
      ["support", "روابط الدعم"],
      ["help", "مساعدة الأوامر"],
    ],
  },
};

export function resolveLanguage(requested, telegramLanguageCode = "") {
  if (requested === "ar" || requested === "en") return requested;
  if (requested === "auto") {
    return String(telegramLanguageCode).toLowerCase().startsWith("ar") ? "ar" : "en";
  }
  return "en";
}

export function t(lang, key, vars = {}) {
  const table = COPY[lang === "ar" ? "ar" : "en"];
  const template = table[key] ?? COPY.en[key] ?? key;
  return String(template).replace(/\{(\w+)\}/g, (_, name) =>
    vars[name] === undefined || vars[name] === null ? "" : String(vars[name]),
  );
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderInline(value) {
  return escapeHtml(value)
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
}

/**
 * Convert the agent's Markdown-ish output into Telegram-safe HTML. Fenced code
 * blocks become <pre><code>, inline code becomes <code>, and everything else
 * is escaped so a stray `<` cannot break the message.
 */
export function renderMarkdownForTelegram(value) {
  const source = String(value ?? "");
  const fence = /```([^\n`]*)\n?([\s\S]*?)```/g;
  let output = "";
  let last = 0;
  for (const match of source.matchAll(fence)) {
    output += renderInline(source.slice(last, match.index));
    output += `<pre><code>${escapeHtml(match[2].trim())}</code></pre>`;
    last = match.index + match[0].length;
  }
  output += renderInline(source.slice(last));
  return output.trim();
}

export function truncate(value, max = 300) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function splitText(text, max = MAX_TELEGRAM_TEXT) {
  const source = String(text ?? "").trim();
  if (!source) return [];
  const chunks = [];
  let remaining = source;
  while (remaining.length > max) {
    let cut = remaining.lastIndexOf("\n", max);
    if (cut < max * 0.6) cut = remaining.lastIndexOf(" ", max);
    if (cut < max * 0.6) cut = max;
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

export function splitMarkdown(text, max = MAX_TELEGRAM_TEXT) {
  let inCode = false;
  return splitText(text, max).map((chunk) => {
    let value = inCode ? `\`\`\`\n${chunk}` : chunk;
    inCode = ((value.match(/```/g) ?? []).length % 2) === 1;
    if (inCode) value += "\n```";
    return value;
  });
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, "0")}s`;
  return `${s}s`;
}

export function statusLabel(lang, status) {
  const table = {
    en: {
      queued: "⏳ Queued",
      running: "🟢 Running",
      completed: "✅ Completed",
      failed: "❌ Failed",
      cancelled: "⏹️ Cancelled",
      interrupted: "⚠️ Interrupted",
    },
    ar: {
      queued: "⏳ في الانتظار",
      running: "🟢 قيد التنفيذ",
      completed: "✅ مكتملة",
      failed: "❌ فشلت",
      cancelled: "⏹️ أُوقفت",
      interrupted: "⚠️ توقفت",
    },
  };
  return table[lang === "ar" ? "ar" : "en"][status] ?? status;
}

export function taskCard(task, lang) {
  const durationSeconds = task.startedAt
    ? ((task.finishedAt ? Date.parse(task.finishedAt) : Date.now()) -
        Date.parse(task.startedAt)) /
      1000
    : 0;
  const lines = [
    `<b>🆔 #${escapeHtml(task.shortId ?? task.id)}</b>`,
    `<b>${t(lang, "taskLabel")}:</b> ${escapeHtml(truncate(task.prompt, 320))}`,
    `<b>${t(lang, "statusLabel")}:</b> ${statusLabel(lang, task.status)}`,
    `<b>${t(lang, "lastAction")}:</b> ${escapeHtml(task.lastAction || t(lang, "noAction"))}`,
  ];
  if (task.status === TASK_STATUS.QUEUED && task.queuePosition) {
    lines.push(`<b>${t(lang, "queuedPosition", { position: task.queuePosition })}</b>`);
  } else if (task.startedAt) {
    lines.push(
      `<b>${t(lang, "durationLabel")}:</b> ${formatDuration(durationSeconds)}`,
    );
  }
  if (task.status === TASK_STATUS.FAILED && task.error) {
    lines.push(`<code>${escapeHtml(truncate(task.error, 500))}</code>`);
  }
  return lines.join("\n");
}

export function taskSummaryLine(task, lang) {
  const label = statusLabel(lang, task.status);
  const duration = task.startedAt
    ? formatDuration(
        ((task.finishedAt ? Date.parse(task.finishedAt) : Date.now()) -
          Date.parse(task.startedAt)) /
          1000,
      )
    : "";
  return `${label} <b>#${escapeHtml(task.shortId ?? task.id)}</b> — ${escapeHtml(
    truncate(task.prompt, 70),
  )}${duration ? ` (${duration})` : ""}`;
}

export function inlineKeyboard(rows) {
  return { inline_keyboard: rows };
}

export function welcomeKeyboard(lang) {
  return inlineKeyboard([
    [
      { text: t(lang, "newTask"), callback_data: "nav:new" },
      { text: t(lang, "tasksButton"), callback_data: "nav:tasks" },
    ],
    [
      { text: t(lang, "statusButton"), callback_data: "nav:status" },
      { text: t(lang, "supportButton"), callback_data: "nav:support" },
    ],
    [
      { text: t(lang, "channelButton"), url: SUPPORT.channel },
      { text: t(lang, "groupButton"), url: SUPPORT.group },
    ],
    [{ text: t(lang, "facebookButton"), url: SUPPORT.facebook }],
  ]);
}

export function taskKeyboard(task, lang, appUrl = "") {
  const rows = [];
  if (task.status === TASK_STATUS.RUNNING || task.status === TASK_STATUS.QUEUED) {
    rows.push([
      { text: t(lang, "cancelButton"), callback_data: `task:cancel:${task.id}` },
      { text: t(lang, "tasksButton"), callback_data: "nav:tasks" },
    ]);
  } else if (task.status === TASK_STATUS.FAILED || task.status === TASK_STATUS.INTERRUPTED) {
    rows.push([
      { text: t(lang, "retryButton"), callback_data: `task:retry:${task.id}` },
      { text: t(lang, "tasksButton"), callback_data: "nav:tasks" },
    ]);
  } else {
    rows.push([
      { text: t(lang, "newTask"), callback_data: "nav:new" },
      { text: t(lang, "tasksButton"), callback_data: "nav:tasks" },
    ]);
  }
  if (task.conversationId && appUrl) {
    rows.push([
      {
        text: t(lang, "viewButton"),
        url: `${appUrl.replace(/\/$/, "")}/conversations/${task.conversationId}`,
      },
    ]);
  }
  return inlineKeyboard(rows);
}

export function supportKeyboard(lang) {
  return inlineKeyboard([
    [
      { text: t(lang, "channelButton"), url: SUPPORT.channel },
      { text: t(lang, "groupButton"), url: SUPPORT.group },
    ],
    [{ text: t(lang, "facebookButton"), url: SUPPORT.facebook }],
    [{ text: t(lang, "shamCashButton"), callback_data: "nav:shamcash" }],
  ]);
}

export function tasksKeyboard(lang) {
  return inlineKeyboard([
    [
      { text: t(lang, "refreshButton"), callback_data: "nav:tasks" },
      { text: t(lang, "newTask"), callback_data: "nav:new" },
    ],
    [{ text: t(lang, "statusButton"), callback_data: "nav:status" }],
  ]);
}

export function commandsForLanguage(lang) {
  return COPY[lang === "ar" ? "ar" : "en"].commands.map(
    ([command, description]) => ({ command, description }),
  );
}

export function languageName(lang) {
  return lang === "ar" ? "العربية" : "English";
}

export function roleLabel(lang, role) {
  if (lang === "ar") {
    return role === "admin" ? "مدير" : role === "user" ? "مستخدم" : "غير مصرّح";
  }
  return role === "admin" ? "admin" : role === "user" ? "user" : "not authorized";
}

export function connectionLabel(lang, connection) {
  const ar = {
    connected: "🟢 متصل",
    connecting: "🟡 جارٍ الاتصال",
    disconnected: "⚪ غير متصل",
    error: "🔴 خطأ",
  };
  const en = {
    connected: "🟢 Connected",
    connecting: "🟡 Connecting",
    disconnected: "⚪ Disconnected",
    error: "🔴 Error",
  };
  return (lang === "ar" ? ar : en)[connection] ?? connection;
}
