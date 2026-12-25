import type { Metadata } from "next";

import { BackToList } from "@/components/BackToList";

export const metadata: Metadata = { title: "개인정보 처리방침 · 오늘공고" };

const EFFECTIVE_DATE = "2026-12-25";

const COLLECTED = [
  {
    when: "가입",
    items: "이메일, 비밀번호(암호화해 저장), 닉네임",
    purpose: "회원 식별, 로그인, 확인 메일 발송, 화면에 이름 표시",
    until: "탈퇴할 때까지",
  },
  {
    when: "내 조건 저장 (선택)",
    items: "출생년도, 성별, 시도·시군구, 소득 구간, 개인·가구·사업자 상황, 관심 분야",
    purpose: "공고 목록 거르기, 신청 자격 판정, 새 공고 알림",
    until: "값을 지우거나 탈퇴할 때까지",
  },
  {
    when: "민감정보 (선택, 따로 동의)",
    items: "장애인, 질병/질환자, 예비부모/난임, 임산부, 다문화가족, 북한이탈주민 해당 여부",
    purpose: "그 대상을 위한 공고의 신청 자격 판정",
    until: "항목을 끄고 저장하거나 탈퇴할 때까지",
  },
  {
    when: "텔레그램 알림 연결 (선택)",
    items: "텔레그램 채팅 ID, 알림 받을 최소 점수, 보낸 공고 목록",
    purpose: "새 공고 알림, 같은 공고를 두 번 보내지 않기",
    until: "채팅 ID와 점수는 연동을 해제할 때까지, 보낸 목록은 탈퇴할 때까지",
  },
  {
    when: "스크랩",
    items: "임의로 만든 사용자 번호, 스크랩한 공고",
    purpose: "스크랩 목록 보여주기 (로그인하지 않아도 쓸 수 있습니다)",
    until: "스크랩을 해제하거나 탈퇴할 때까지. 스크랩이 없는 비회원 번호는 90일 뒤 지웁니다",
  },
  {
    when: "판정 이용 기록",
    items: "사용자 번호, 판정 건수와 처리 시간",
    purpose: "하루 이용 한도, 장애 확인",
    until: "90일",
  },
];

const RECIPIENTS = [
  {
    name: "Supabase",
    where: "대한민국(서울)에 있는 서버",
    task: "데이터베이스와 로그인 운영",
    items: "위에 적은 모든 항목",
    until: "위에 적은 기간",
  },
  {
    name: "Vercel",
    where: "대한민국(서울)에 있는 서버",
    task: "웹사이트 운영",
    items: "화면을 열 때 오가는 정보. 접속 기록에 IP 주소와 시각이 남을 수 있습니다",
    until: "Vercel의 접속 기록 보관 기간",
  },
  {
    name: "Google (Gmail)",
    where: "국외",
    task: "가입 확인과 비밀번호 재설정 메일 발송",
    items: "이메일 주소, 메일 내용",
    until: "발송 계정의 보낸 메일함을 비울 때까지. 탈퇴한 뒤에도 남아 있을 수 있습니다",
  },
  {
    name: "OpenAI",
    where: "미국",
    task: "신청 자격 판정",
    items: "내 조건(관심 분야 제외)과 공고 원문. 이름·이메일·사용자 번호는 보내지 않습니다",
    until: "오남용 감시 기록으로 최대 30일. 모델 학습에는 쓰이지 않습니다",
  },
  {
    name: "Telegram",
    where: "국외",
    task: "알림 발송",
    items: "채팅 ID, 알림 내용(공고 제목, 점수, 판정 사유)",
    until: "Telegram의 보관 정책",
  },
];

export default function PrivacyPage() {
  return (
    <main className="max-w-read text-compact mx-auto w-full px-4 py-8">
      <BackToList className="btn btn-ghost px-0">← 목록으로</BackToList>

      <h1 className="text-title mt-3">개인정보 처리방침</h1>
      <p className="text-muted mt-2">
        시행일 {EFFECTIVE_DATE}. 공고 목록과 상세는 개인정보 없이 볼 수 있습니다. 만 14세 미만은 가입할 수
        없습니다.
      </p>

      <Section title="1. 모으는 정보">
        <dl className="flex flex-col gap-4">
          {COLLECTED.map((c) => (
            <Entry
              key={c.when}
              title={c.when}
              lines={[`항목: ${c.items}`, `목적: ${c.purpose}`, `보관: ${c.until}`]}
            />
          ))}
        </dl>
      </Section>

      <Section title="2. 맡기는 곳과 국외 이전">
        <dl className="flex flex-col gap-4">
          {RECIPIENTS.map((r) => (
            <Entry
              key={r.name}
              title={`${r.name} — ${r.where}`}
              lines={[`하는 일: ${r.task}`, `항목: ${r.items}`, `보관: ${r.until}`]}
            />
          ))}
        </dl>
        <p className="mt-4">
          Google에는 메일을 보낼 때마다, OpenAI에는 판정할 때마다, Telegram에는 알림을 보낼 때마다 암호화된 통신으로
          전달합니다. 원하지 않으면 가입하지 않거나, 내 조건을 비워 두거나, 텔레그램을 연결하지 않으면 됩니다. 이때 그
          기능만 쓸 수 없고 목록과 상세는 그대로 볼 수 있습니다.
        </p>
      </Section>

      <Section title="3. 자격 판정">
        <p>
          판정은 프로그램과 AI가 자동으로 하며 참고용입니다. 실제 자격은 공고를 낸 기관이 정합니다. 결과는 조건이
          같은 사람끼리 함께 쓰도록 저장하고, 누구의 것인지는 적지 않습니다.
        </p>
      </Section>

      <Section title="4. 쿠키">
        <p>
          로그인과 스크랩을 유지하는 쿠키만 씁니다. 광고나 방문 분석 쿠키는 없습니다. 브라우저 설정에서 막을 수
          있지만, 그러면 로그인과 스크랩을 쓸 수 없습니다.
        </p>
      </Section>

      <Section title="5. 내 정보 보기·고치기·지우기">
        <p>
          로그인한 뒤 내 조건 화면에서 직접 보고 고칠 수 있습니다. 같은 화면 아래의 계정 삭제를 누르면 계정, 조건,
          스크랩, 텔레그램 연동을 바로 지웁니다. 동의를 거두거나 처리를 멈춰 달라는 요청은 아래로 보내 주세요.
        </p>
      </Section>

      <Section title="6. 보호 조치">
        <p>
          모든 통신을 암호화하고, 비밀번호는 되돌릴 수 없게 바꿔 저장합니다. 저장한 조건은 본인 계정으로만 읽을 수
          있게 데이터베이스에서 막아 둡니다.
        </p>
      </Section>

      <Section title="7. 문의">
        <p>개인정보 보호책임자: {process.env.PRIVACY_CONTACT || "등록 준비 중"}</p>
        <p className="mt-2">
          다른 기관의 도움이 필요하면 개인정보침해신고센터(국번 없이 118, privacy.kisa.or.kr)에 문의할 수 있습니다.
        </p>
      </Section>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="text-sub">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Entry({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div>
      <dt className="font-semibold">{title}</dt>
      {lines.map((line) => (
        <dd key={line} className="text-muted">
          {line}
        </dd>
      ))}
    </div>
  );
}
