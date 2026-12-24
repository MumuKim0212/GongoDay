"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { saveProfile, type SaveState } from "@/app/profile/actions";
import { submitWith } from "@/lib/form";
import {
  BIRTH_YEAR_MIN,
  BUSINESS_STATUSES,
  GENDERS,
  HOUSEHOLDS,
  INCOME_BRACKETS,
  INCOME_BRACKET_RATIOS,
  MEDIAN_INCOME_MONTHLY,
  MEDIAN_INCOME_SOURCE,
  MEDIAN_INCOME_YEAR,
  SENSITIVE_CODES,
  SIDO_OPTIONS,
  SIGUNGU_OPTIONS,
  SITUATIONS,
  type Option,
} from "@/lib/profile/schema";
import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/lib/sources/category";

const THIS_YEAR = new Date().getFullYear();
const BIRTH_YEARS = Array.from({ length: THIS_YEAR - BIRTH_YEAR_MIN + 1 }, (_, i) => THIS_YEAR - i);

export type ProfileValues = {
  nickname: string | null;
  birth_year: number | null;
  gender: string | null;
  region_sido: string | null;
  region_sigungu: string | null;
  income_bracket: string | null;
  situations: string[];
  household: string[];
  business_status: string | null;
  interests: string[];
  sensitive_agreed_at: string | null;
};

const isSensitive = (codes: unknown[]) => codes.some((c) => SENSITIVE_CODES.includes(String(c)));

export function ProfileForm({ initial }: { initial: ProfileValues | null }) {
  const [state, formAction, pending] = useActionState<SaveState, FormData>(saveProfile, null);
  const [sido, setSido] = useState(initial?.region_sido ?? "");
  const [sigungu, setSigungu] = useState(initial?.region_sigungu ?? "");
  const [income, setIncome] = useState(initial?.income_bracket ?? "");
  const [sensitive, setSensitive] = useState(() =>
    isSensitive([...(initial?.situations ?? []), ...(initial?.household ?? [])]),
  );

  const interests = initial?.interests ?? ["job", "housing"];

  return (
    <form
      action={formAction}
      onSubmit={submitWith(formAction)}
      onChange={(e) => {
        const data = new FormData(e.currentTarget);
        setSensitive(isSensitive([...data.getAll("situations"), ...data.getAll("household")]));
      }}
      className="mt-6 space-y-7"
    >
      <Section legend="이름(닉네임)">
        <input
          type="text"
          name="nickname"
          defaultValue={initial?.nickname ?? ""}
          maxLength={20}
          aria-label="이름(닉네임)"
          className="input max-w-60"
        />
        <Hint>목록 오른쪽 위에 보이는 이름입니다. 판정에는 쓰지 않습니다.</Hint>
      </Section>

      <Section legend="출생년도">
        <select
          name="birth_year"
          defaultValue={initial?.birth_year ?? ""}
          aria-label="출생년도"
          className="input w-auto"
        >
          <option value="">선택 안 함</option>
          {BIRTH_YEARS.map((y) => (
            <option key={y} value={y}>
              {y}년
            </option>
          ))}
        </select>
        <Hint>연도만 받습니다. 나이 조건은 앞뒤로 1년 여유를 두고 봅니다.</Hint>
      </Section>

      <Section legend="성별">
        <Radios name="gender" options={GENDERS} value={initial?.gender} />
      </Section>

      <Section legend="사는 곳">
        <div className="flex flex-wrap gap-2">
          <select
            name="region_sido"
            value={sido}
            onChange={(e) => {
              setSido(e.target.value);
              setSigungu("");
            }}
            aria-label="시도"
            className="input w-auto"
          >
            <option value="">선택 안 함</option>
            {SIDO_OPTIONS.map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </select>

          <select
            name="region_sigungu"
            value={sigungu}
            onChange={(e) => setSigungu(e.target.value)}
            disabled={sido === ""}
            aria-label="시군구"
            className="input w-auto disabled:opacity-45"
          >
            <option value="">시군구 선택 안 함</option>
            {(SIGUNGU_OPTIONS[sido] ?? []).map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <Hint>
          지금은 서울·인천·경기만 지원합니다. 시군구는 골라도 되고 안 골라도 됩니다 — 고르면 그 구 전용
          정책이 더 정확해지고, 안 골라도 시도 전체 정책은 그대로 보입니다.
        </Hint>
      </Section>

      <Section legend="소득 구간">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <select
            name="income_bracket"
            defaultValue={initial?.income_bracket ?? ""}
            onChange={(e) => setIncome(e.target.value)}
            aria-label="소득 구간"
            className="input w-auto"
          >
            <option value="">선택 안 함</option>
            {INCOME_BRACKETS.map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </select>
          <MedianIncomeNote code={income} />
        </div>
      </Section>

      <Section legend="개인 상황">
        <Checks name="situations" options={SITUATIONS} values={initial?.situations} />
        <Hint>
          <strong>해당되는 것을 빠짐없이 골라주세요.</strong> 장애인·대학생·보훈대상자·질병처럼 그 대상만
          신청할 수 있는 정책은, 체크하지 않으면 조건이 어긋난 것으로 보고 &apos;아님&apos;으로 접힙니다.
        </Hint>
      </Section>

      <Section legend="가구 상황">
        <Checks name="household" options={HOUSEHOLDS} values={initial?.household} />
        <Hint>
          이 항목으로는 정책을 걸러내지 않습니다. 1인가구와 무주택세대가 서로 배타적인 조건이 아니라서,
          코드로 단정하지 않고 AI 판정의 참고 자료로만 씁니다.
        </Hint>
      </Section>

      {sensitive ? (
        <Section legend="민감정보 처리 동의">
          <label className="text-small flex items-start gap-2">
            <input
              type="checkbox"
              name="sensitive_agreed"
              required
              defaultChecked={Boolean(initial?.sensitive_agreed_at)}
              className="mt-1"
            />
            <span>(필수) 건강·출신에 관한 항목을 자격 판정에 쓰는 데 동의합니다.</span>
          </label>
          <Hint>
            장애인·질병/질환자·예비부모/난임·임산부·다문화가족·북한이탈주민이 해당합니다. 판정할 때 이름과 이메일
            없이 OpenAI(미국)로 보냅니다. 항목을 끄고 저장하거나 탈퇴하면 지웁니다. 동의하지 않으려면 이 항목들을
            꺼 주세요. 나머지 조건만으로도 판정합니다.{" "}
            <Link href="/privacy" target="_blank" className="text-accent-ink underline">
              개인정보 처리방침
            </Link>
          </Hint>
        </Section>
      ) : null}

      <Section legend="사업자 상황">
        <Radios name="business_status" options={BUSINESS_STATUSES} value={initial?.business_status} />
      </Section>

      <Section legend="관심 분야">
        <Checks
          name="interests"
          options={CATEGORIES.filter((c) => c !== "etc").map((c) => ({
            code: c,
            label: CATEGORY_LABELS[c as Category],
          }))}
          values={interests}
        />
        <Hint>
          목록에서 기본으로 켜질 분야입니다. 목록에서 언제든 바꿀 수 있고, 하나도 고르지 않으면
          일자리·창업·주거 두 개로 봅니다.
        </Hint>
      </Section>

      <div className="border-t-[var(--divider)] flex flex-wrap items-center gap-3 border-t pt-5">
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "저장 중…" : "저장"}
        </button>
        <p
          aria-live="polite"
          className={`text-small ${state?.ok === false ? "text-danger" : "text-muted"}`}
        >
          {state?.message ?? ""}
        </p>
      </div>
    </form>
  );
}

function Section({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="text-sub">{legend}</legend>
      <div className="mt-2">{children}</div>
    </fieldset>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="text-micro text-muted mt-2">{children}</p>;
}

function MedianIncomeNote({ code }: { code: string }) {
  const ratio = INCOME_BRACKET_RATIOS[code];
  if (!ratio) return null;

  return (
    <p className="text-micro text-muted">
      1인 가구 {amount(ratio, 1)} · 4인 가구 {amount(ratio, 4)}
      <br />
      <a
        href={MEDIAN_INCOME_SOURCE.url}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[var(--accent-ink)] underline"
      >
        {MEDIAN_INCOME_YEAR}년 기준 중위소득 · {MEDIAN_INCOME_SOURCE.label} ↗
      </a>
    </p>
  );
}

function amount([lo, hi]: [number, number | null], size: 1 | 4): string {
  const won = (pct: number) =>
    Math.round((MEDIAN_INCOME_MONTHLY[size] * pct) / 100).toLocaleString("ko-KR");

  if (hi === null) return `월 ${won(lo)}원 초과`;
  if (lo === 0) return `월 ${won(hi)}원 이하`;
  return `월 ${won(lo)} ~ ${won(hi)}원`;
}

function Radios({
  name,
  options,
  value,
}: {
  name: string;
  options: Option[];
  value: string | null | undefined;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {[{ code: "", label: "선택 안 함" }, ...options].map((o) => (
        <label key={o.code} className="tag tag-btn tag-outline chip">
          <input type="radio" name={name} value={o.code} defaultChecked={(value ?? "") === o.code} />
          {o.label}
        </label>
      ))}
    </div>
  );
}

function Checks({
  name,
  options,
  values,
}: {
  name: string;
  options: Option[];
  values: string[] | undefined;
}) {
  const on = new Set(values ?? []);
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <label key={o.code} className="tag tag-btn tag-outline chip">
          <input type="checkbox" name={name} value={o.code} defaultChecked={on.has(o.code)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}
