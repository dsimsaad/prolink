/**
 * Fixed reaction list (enforced identically by database CHECK constraint)
 * and curated composer emoji groups (user content, not interface decoration).
 */

export const REACTION_EMOJIS = [
  { emoji: "👍", label: "Thumbs up" },
  { emoji: "❤️", label: "Heart" },
  { emoji: "😂", label: "Laugh" },
  { emoji: "😮", label: "Surprised" },
  { emoji: "🙏", label: "Thank you" },
  { emoji: "✅", label: "Done" },
] as const;

export interface EmojiGroup {
  id: string;
  label: string;
  items: readonly string[];
}

export const COMPOSER_EMOJI_GROUPS: readonly EmojiGroup[] = [
  {
    id: "smileys",
    label: "Smileys",
    items: [
      "😀", "😃", "😄", "😁", "😊", "🙂", "😉", "😌", "😍", "🥰",
      "😂", "🤣", "😅", "😇", "🤔", "🤨", "😮", "😯", "😔", "😞",
    ],
  },
  {
    id: "gestures",
    label: "Gestures & People",
    items: [
      "👍", "👎", "👌", "✌️", "🤞", "🤝", "👏", "🙌", "🙏", "💪",
      "👋", "🤙", "☝️", "👇", "👉", "👈", "🙋", "🧑‍🔧", "👷", "🏠",
    ],
  },
  {
    id: "work",
    label: "Work & Schedule",
    items: [
      "🔧", "🔨", "🪛", "🪚", "⚡", "💡", "🔌", "🚿", "🚰", "❄️",
      "🎨", "🧹", "📦", "🪜", "📏", "📍", "🕒", "📅", "📞", "💬",
    ],
  },
  {
    id: "symbols",
    label: "Status & Symbols",
    items: [
      "✅", "❌", "⚠️", "❓", "❗", "⭐", "💯", "🔥", "❤️", "💚",
      "🎉", "✨", "🔔", "🔒", "📸", "🧾", "💵", "🚗", "🏍️", "🏁",
    ],
  },
] as const;
