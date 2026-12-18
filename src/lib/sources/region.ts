import { SIGUNGU_TO_SIDO } from "./regions.generated";

export const SIDO_NAMES: Record<string, string> = {
  "11": "서울특별시",
  "12": "전남광주통합특별시",
  "26": "부산광역시",
  "27": "대구광역시",
  "28": "인천광역시",
  "30": "대전광역시",
  "31": "울산광역시",
  "36": "세종특별자치시",
  "41": "경기도",
  "43": "충청북도",
  "44": "충청남도",
  "47": "경상북도",
  "48": "경상남도",
  "50": "제주특별자치도",
  "51": "강원특별자치도",
  "52": "전북특별자치도",
};

export const CAPITAL_AREA_SIDOS = ["11", "28", "41"];

const SIDO_ALIASES: Record<string, string> = {
  광주광역시: "12",
  전라남도: "12",
  강원도: "51",
  전라북도: "52",
  제주도: "50",
  세종시: "36",
};

const SIDO_PREFIXES: Array<[string, string]> = [
  ...Object.entries(SIDO_NAMES).map(([code, name]): [string, string] => [name, code]),
  ...Object.entries(SIDO_ALIASES).map(([name, code]): [string, string] => [name, code]),
].sort((a, b) => b[0].length - a[0].length);

export type RegionFields = {
  is_nationwide: boolean;
  region_sidos: string[];
  region_sigungu: string | null;
  region_codes: string[];
};

export function youthRegion(zipCd: unknown): RegionFields {
  const codes = String(zipCd ?? "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);

  const sidos = [...new Set(codes.map((c) => c.slice(0, 2)))].sort();

  return {
    is_nationwide: sidos.length >= 15,
    region_sidos: sidos,
    region_sigungu: null,
    region_codes: codes,
  };
}

export function gov24Region(orgName: unknown, orgType: unknown, title: unknown): RegionFields {
  const none: RegionFields = {
    is_nationwide: true,
    region_sidos: [],
    region_sigungu: null,
    region_codes: [],
  };

  if (String(orgType ?? "").trim() === "중앙행정기관") return none;

  const name = String(orgName ?? "").trim();
  const hit = SIDO_PREFIXES.find(([sidoName]) => name.startsWith(sidoName));
  if (!hit) return fallback(name, String(title ?? "").trim());

  const [sidoName, code] = hit;
  const rest = name.slice(sidoName.length);

  const word = /^\s/.test(rest) ? rest.trim().split(/\s+/)[0] : "";
  const sigungu = /[시군구]$/.test(word) ? word : null;

  return {
    is_nationwide: false,
    region_sidos: [code],
    region_sigungu: sigungu,
    region_codes: [],
  };
}

function fallback(name: string, title: string): RegionFields {
  const sg = SIGUNGU_TO_SIDO.find(([sigunguName]) => name.includes(sigunguName));
  if (sg) {
    return { is_nationwide: false, region_sidos: [sg[1]], region_sigungu: sg[0], region_codes: [] };
  }

  const sd = SIDO_PREFIXES.find(([sidoName]) => name.includes(sidoName));
  if (sd) {
    return { is_nationwide: false, region_sidos: [sd[1]], region_sigungu: null, region_codes: [] };
  }

  const t = SIDO_PREFIXES.find(([sidoName]) => title.includes(sidoName));
  if (t) {
    return { is_nationwide: false, region_sidos: [t[1]], region_sigungu: null, region_codes: [] };
  }

  return { is_nationwide: true, region_sidos: [], region_sigungu: null, region_codes: [] };
}
