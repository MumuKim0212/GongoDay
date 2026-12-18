import { createHash } from "node:crypto";

import { GATE_VERSION, type Profile } from "./gate";
import { MODEL } from "./openai";
import { SYSTEM_PROMPT, buildProfileText } from "./prompt";

const digest = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 32);

const RULES = digest(JSON.stringify([SYSTEM_PROMPT, MODEL, GATE_VERSION]));

export const SIGNATURE_COLUMNS =
  "birth_year, gender, region_sido, region_sigungu, income_bracket, situations, household, business_status";

export function profileSignature(profile: Profile, refYear?: number): string {
  const sorted: Profile = {
    ...profile,
    situations: [...profile.situations].sort(),
    household: [...profile.household].sort(),
  };
  return `p=${digest(buildProfileText(sorted, refYear))}|r=${RULES}`;
}
