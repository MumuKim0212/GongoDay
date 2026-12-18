const WS = /\s/;

export type Normalized = {
  text: string;
  map: number[];
};

export function normalize(src: string): Normalized {
  const chars: string[] = [];
  const map: number[] = [];

  for (let i = 0; i < src.length; ) {
    if (WS.test(src[i])) {
      const runStart = i;
      while (i < src.length && WS.test(src[i])) i++;
      if (chars.length > 0) {
        chars.push(" ");
        map.push(runStart);
      }
      continue;
    }
    chars.push(src[i]);
    map.push(i);
    i++;
  }

  if (chars[chars.length - 1] === " ") {
    chars.pop();
    map.pop();
  }

  return { text: chars.join(""), map };
}

export function locateQuote(
  sourceText: string,
  quote: string,
): { start: number; end: number } | null {
  const src = normalize(sourceText);
  const needle = normalize(quote).text;
  if (!needle) return null;

  const at = src.text.indexOf(needle);
  if (at < 0) return null;

  return { start: src.map[at], end: src.map[at + needle.length - 1] + 1 };
}
