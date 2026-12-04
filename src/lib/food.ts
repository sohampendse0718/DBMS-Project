// Food photos matched by item name, with optional DB image_url override.
const MAP: [RegExp, string][] = [
  [/paneer\s*roll/i, "/food/paneer-roll.png"],
  [/poha/i, "/food/kanda-poha.png"],
  [/idli/i, "/food/idli-sambar.png"],
  [/lemon\s*tea/i, "/food/lemon-tea.png"],
  [/bun\s*maska/i, "/food/bun-maska.png"],
  [/samosa/i, "/food/samosa.png"],
  [/vada\s*pav/i, "/food/vadapav.png"],
  [/iced\s*tea/i, "/food/icedtea.png"],
  [/coffee/i, "/food/coffee.png"],
  [/thali/i, "/food/thali.png"],
  [/biryani/i, "/food/biryani.png"],
  [/gulab|jamun/i, "/food/gulab.png"],
  [/chai|tea/i, "/food/chai.png"],
];

export const BUILTIN_FOOD_IMAGES: { label: string; url: string }[] = [
  { label: "Auto-match by name", url: "" },
  { label: "Samosa", url: "/food/samosa.png" },
  { label: "Vada Pav", url: "/food/vadapav.png" },
  { label: "Paneer Roll", url: "/food/paneer-roll.png" },
  { label: "Masala Chai", url: "/food/chai.png" },
  { label: "Lemon Tea", url: "/food/lemon-tea.png" },
  { label: "Cold Coffee", url: "/food/coffee.png" },
  { label: "Iced Tea", url: "/food/icedtea.png" },
  { label: "Veg Thali", url: "/food/thali.png" },
  { label: "Chicken Biryani", url: "/food/biryani.png" },
  { label: "Kanda Poha", url: "/food/kanda-poha.png" },
  { label: "Idli Sambar", url: "/food/idli-sambar.png" },
  { label: "Gulab Jamun", url: "/food/gulab.png" },
  { label: "Chai + Bun Maska", url: "/food/bun-maska.png" },
];

export function foodImage(name: string, imageUrl?: string | null): string | null {
  if (imageUrl && imageUrl.trim()) return imageUrl.trim();
  for (const [re, src] of MAP) if (re.test(name)) return src;
  return null;
}
