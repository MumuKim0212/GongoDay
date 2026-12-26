const PATHS = {
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  bookmark: <path d="M6.5 4h11v16l-5.5-4-5.5 4z" />,
  edit: <path d="M5 19l1-4L16.5 4.5l3 3L9 18z" />,
  next: <path d="M9.5 5l7 7-7 7" />,
  back: <path d="M14.5 5l-7 7 7 7" />,
  external: (
    <>
      <path d="M8 5h11v11" />
      <path d="M19 5L6 18" />
    </>
  ),
};

export function Icon({
  name,
  size = 20,
  weight = 1.8,
  filled = false,
}: {
  name: keyof typeof PATHS;
  size?: number;
  weight?: number;
  filled?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {PATHS[name]}
    </svg>
  );
}
