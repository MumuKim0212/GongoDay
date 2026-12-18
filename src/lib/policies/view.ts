export type View = "tile" | "list";

export function parseView(raw: string | null | undefined): View {
  return raw === "list" ? "list" : "tile";
}
