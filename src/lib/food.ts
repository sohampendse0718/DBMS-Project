// Food photos exported from the Figma wireframes. The schema (Document 3) has no
// image column, so photos are matched by item name; other items get a placeholder tile.
const MAP: [RegExp, string][] = [
  [/samosa/i, "/food/samosa.png"],
  [/vada\s*pav/i, "/food/vadapav.png"],
  [/iced\s*tea/i, "/food/icedtea.png"],
  [/coffee/i, "/food/coffee.png"],
  [/thali/i, "/food/thali.png"],
  [/biryani/i, "/food/biryani.png"],
  [/gulab|jamun/i, "/food/gulab.png"],
  [/chai|tea/i, "/food/chai.png"],
];

export function foodImage(name: string): string | null {
  for (const [re, src] of MAP) if (re.test(name)) return src;
  return null;
}
