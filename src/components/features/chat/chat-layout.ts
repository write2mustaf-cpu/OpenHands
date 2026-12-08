export const CHAT_BODY_CLASS_NAME =
  "relative flex h-full min-h-0 flex-col justify-between";

// A single centered conversation rail, like a native chat app: the message
// column and composer share the same reading width, while the surrounding
// canvas keeps the scroll surface full-bleed.
export const CHAT_SCROLL_CLASS_NAME =
  "custom-scrollbar-always mx-auto flex w-full max-w-3xl min-h-0 grow flex-col gap-2 overflow-x-hidden overflow-y-auto px-3 pt-6 pb-8 sm:px-6";

// The message list adds the old `last:mb-4` (16px) on top of the column's own
// `pb-8`, whatever trails the list. Applied only where the message list renders,
// not on the launch view, which never had the per-message margin.
export const CHAT_SCROLL_BOTTOM_PADDING_CLASS_NAME = "pb-12";

export const CHAT_COMPOSER_CLASS_NAME =
  "mx-auto flex w-full max-w-3xl shrink-0 flex-col gap-1.5 px-3 pb-3 sm:px-6 sm:pb-4";
