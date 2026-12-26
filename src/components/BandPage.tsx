import { BackToList } from "./BackToList";
import { Icon } from "./icons";

// A page with its title on the blue band. The first card lies over the lower edge of the band.
export function BandPage({
  header,
  title,
  titleSize = "text-page",
  lead,
  side,
  children,
}: {
  header: React.ReactNode;
  title: React.ReactNode;
  titleSize?: "text-page" | "text-hero";
  lead?: React.ReactNode;
  side?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <>
      <div className="band">
        {header}
        <div className="mx-auto flex max-w-page flex-wrap items-center gap-x-12 gap-y-8 px-5 pb-24 md:px-6 md:pt-2 md:pb-26">
          <div className="min-w-0 flex-[1_1_440px]">
            <BackToList className="link text-band-muted text-[16px]">
              <Icon name="back" weight={2.2} />
              공고 목록
            </BackToList>
            <h1 className={`mt-1 md:mt-3 ${titleSize}`}>{title}</h1>
            {lead}
          </div>
          {side}
        </div>
      </div>
      <main className="relative mx-auto -mt-16 w-full max-w-page px-3 pb-14 md:px-6 md:pb-20">{children}</main>
    </>
  );
}
