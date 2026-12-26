import { SIDO_NAMES } from "@/lib/sources/region";
import type { Profile } from "@/lib/verdict/gate";

import { CODE_LABELS, SENSITIVE_CODES } from "./schema";

// The situations that say what a person is called.
const NOUNS: Record<string, string> = {
  JA0326: "직장인",
  JA0327: "구직자",
  JA0320: "대학(원)생",
  JA0319: "고등학생",
  JA0318: "중학생",
  JA0317: "초등학생",
  JA0313: "농업인",
  JA0314: "어업인",
  JA0315: "축산업인",
  JA0316: "임업인",
};

const OTHERS_MAX = 3;

type Introduction = {
  region: string | null;
  // Birth year and occupation. Empty when neither is set.
  who: string[];
  particle: "이" | "가";
  others: string[];
};

// The saved conditions as the words of the list's title. Sensitive ones are counted, never named:
// the title is the first thing anyone who sees the screen reads.
export function introduce(profile: Profile): Introduction {
  const sido = SIDO_NAMES[profile.region_sido ?? ""]?.slice(0, 2);
  const occupation = profile.situations.find((code) => code in NOUNS);

  const who = [
    profile.birth_year === null ? null : `${profile.birth_year}년생`,
    occupation === undefined ? null : NOUNS[occupation],
  ].filter((v): v is string => v !== null);

  const rest = [
    ...profile.household,
    ...profile.situations.filter((code) => code !== occupation),
    profile.income_bracket,
    profile.business_status,
    profile.gender,
  ].filter((v): v is string => v !== null);
  const named = rest
    .filter((code) => !SENSITIVE_CODES.includes(code))
    .slice(0, OTHERS_MAX)
    .map((code) => CODE_LABELS[code]);
  const unnamed = rest.length - named.length;
  if (unnamed > 0) named.push(named.length > 0 ? `${named.pop()} 외 ${unnamed}개` : `다른 조건 ${unnamed}개`);

  return {
    region: sido === undefined ? null : [sido, profile.region_sigungu].filter(Boolean).join(" "),
    who,
    particle: endsWithConsonant(who.at(-1) ?? "") ? "이" : "가",
    others: named,
  };
}

function endsWithConsonant(word: string): boolean {
  const syllable = word.charCodeAt(word.length - 1) - 0xac00;
  return syllable >= 0 && syllable % 28 > 0;
}
