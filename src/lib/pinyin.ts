import { pinyin } from "pinyin-pro";

const HAN = /\p{Script=Han}/u;
const cache = new Map<string, string[]>();

/** Full pinyin and initials of a title, for `List.Item` keywords. Empty when the title has no Chinese characters. */
export function pinyinKeywords(title: string): string[] {
  if (!HAN.test(title)) return [];
  let keywords = cache.get(title);
  if (!keywords) {
    const full = pinyin(title, { toneType: "none", type: "array", nonZh: "consecutive" });
    const initials = pinyin(title, { pattern: "first", toneType: "none", type: "array", nonZh: "consecutive" });
    keywords = [full.join(""), full.join(" "), initials.join("")];
    cache.set(title, keywords);
  }
  return keywords;
}
