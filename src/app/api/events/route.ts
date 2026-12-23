import { NextResponse, type NextRequest } from "next/server";

import { readFeed } from "@/lib/policies/feed";
import { createClient } from "@/lib/supabase/server";

// Public read-only feed for agents. No profile is stored and no AI is called.
// Rate limiting is a Vercel WAF rule, not code (docs/ARCHITECTURE.md §12).
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const { status, body } = await readFeed(searchParams, origin, createClient);
  return NextResponse.json(body, { status });
}
