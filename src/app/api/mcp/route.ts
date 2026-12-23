import { createFeedMcp } from "@/lib/policies/mcp";
import { createClient } from "@/lib/supabase/server";

// Remote MCP server over the same data as /api/events. Stateless, so POST only.
export const POST = createFeedMcp(createClient);
