import { READ_TOOLS, type TTool } from "@/lib/mcp/tools.ts";
import { DEBUG_TOOLS } from "@/lib/mcp/debug.ts";
import { MANAGE_TOOLS, OPERATE_TOOLS } from "@/lib/mcp/actions.ts";

/** Every MCP tool, in the order clients list them (PLAN §34.4). */
export const MCP_TOOLS: TTool[] = [
  ...READ_TOOLS,
  ...DEBUG_TOOLS,
  ...OPERATE_TOOLS,
  ...MANAGE_TOOLS,
];
