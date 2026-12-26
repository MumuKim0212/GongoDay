const DATE = "(\\d{8}|\\d{4}[.\\-]\\s?\\d{1,2}[.\\-]\\s?\\d{1,2}\\.?)";

const RANGE = new RegExp(`${DATE}\\s*[~∼～]\\s*${DATE}`, "g");

const SEPARATORS = /\\N|[\s,/]/g;

function toIsoDate(raw: string): string | null {
  const parts = /^\d{8}$/.test(raw)
    ? [raw.slice(0, 4), raw.slice(4, 6), raw.slice(6, 8)]
    : raw.split(/[.\-]\s?/);
  const [year, month, day] = parts.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 2000 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

export function applyEndDate(period: string | null): string | null {
  if (period === null) return null;
  const ranges = [...period.matchAll(RANGE)];
  if (ranges.length === 0) return null;
  if (period.replace(RANGE, "").replace(SEPARATORS, "") !== "") return null;

  let latest: string | null = null;
  for (const [, from, to] of ranges) {
    const start = toIsoDate(from);
    const end = toIsoDate(to);
    if (start === null || end === null || end < start) return null;
    if (latest === null || end > latest) latest = end;
  }
  return latest;
}

export function todayInSeoul(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);
}

export function isExpired(applyEnd: string | null, today = todayInSeoul()): boolean {
  return applyEnd !== null && applyEnd < today;
}

export type Closing = {
  // 'ended': the source says so. 'delisted': the source no longer lists it.
  closed_reason: "ended" | "delisted" | null;
  apply_end: string | null;
};

export function closedLabel({ closed_reason, apply_end }: Closing, today = todayInSeoul()): string | null {
  if (closed_reason === "delisted") return "원문 삭제됨";
  return closed_reason === "ended" || isExpired(apply_end, today) ? "마감" : null;
}

// The SQL side of closedLabel(): change both together.
export function onlyOpen<Q>(query: Q, today = todayInSeoul()): Q {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- PostgREST 빌더는 체이닝마다 타입이 바뀐다
  return (query as any).is("closed_reason", null).or(`apply_end.is.null,apply_end.gte.${today}`);
}

export function onlyClosed<Q>(query: Q, today = todayInSeoul()): Q {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 위와 같다
  return (query as any).or(`closed_reason.not.is.null,apply_end.lt.${today}`);
}

export function needsPeriodCheck(period: string | null, applyEnd: string | null): boolean {
  return applyEnd === null && !(period ?? "").includes("상시");
}

const SOON_DAYS = 30;

function daysLeft(applyEnd: string, today: string): number {
  return (Date.parse(applyEnd) - Date.parse(today)) / 86_400_000;
}

export function dDay(applyEnd: string, today = todayInSeoul()): string {
  const days = daysLeft(applyEnd, today);
  return days === 0 ? "D-DAY" : `D-${days}`;
}

export function closesSoon(applyEnd: string | null, today = todayInSeoul()): applyEnd is string {
  return applyEnd !== null && daysLeft(applyEnd, today) <= SOON_DAYS;
}

export function koreanDate(iso: string, today = todayInSeoul()): string {
  const [year, month, day] = iso.split("-").map(Number);
  return `${iso.slice(0, 4) === today.slice(0, 4) ? "" : `${year}년 `}${month}월 ${day}일`;
}

export function deadlineText(period: string | null, applyEnd: string | null, today = todayInSeoul()): string {
  if (applyEnd !== null) return `${koreanDate(applyEnd, today)}까지`;
  return needsPeriodCheck(period, applyEnd) ? "기간 확인 필요" : "상시 신청";
}

// The next opening day, or null when a range covers today or none is known.
export function opensOn(period: string | null, today = todayInSeoul()): string | null {
  let next: string | null = null;
  for (const [, from, to] of (period ?? "").matchAll(RANGE)) {
    const start = toIsoDate(from);
    const end = toIsoDate(to);
    if (start === null || end === null || end < today) continue;
    if (start <= today) return null;
    if (next === null || start < next) next = start;
  }
  return next;
}

export function readablePeriod(period: string): string {
  const dots = (iso: string) => iso.split("-").map(Number).join(".");
  return period.replace(RANGE, (range, from, to) => {
    const start = toIsoDate(from);
    const end = toIsoDate(to);
    if (start === null || end === null) return range;
    return `${dots(start)} ~ ${dots(start.slice(0, 4) === end.slice(0, 4) ? end.slice(5) : end)}`;
  });
}
