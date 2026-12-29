// The colours a shop can choose for its page. The colour values are in index.css
// ([data-theme=...]): a page with a strict CSP can't get them any other way. `dot` is the class
// of the sample in the dashboard. Keep the ids in step with businesses_theme_check (0011).
export const THEMES = [
  { id: "green", label: "Hara", dot: "bg-[#15803d]" },
  { id: "blue", label: "Neela", dot: "bg-[#1d4ed8]" },
  { id: "red", label: "Laal", dot: "bg-[#b91c1c]" },
  { id: "orange", label: "Narangi", dot: "bg-[#c2410c]" },
  { id: "purple", label: "Baingani", dot: "bg-[#7e22ce]" },
  { id: "pink", label: "Gulabi", dot: "bg-[#be185d]" },
  { id: "teal", label: "Firozi", dot: "bg-[#0f766e]" },
  { id: "brown", label: "Bhura", dot: "bg-[#7c4a21]" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];
export const THEME_IDS = THEMES.map((t) => t.id) as [ThemeId, ...ThemeId[]];
