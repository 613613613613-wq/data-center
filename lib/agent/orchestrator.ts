/**
 * Claude-powered agent loop. Streams reasoning trace + final answer via SSE.
 *
 * Shape mimics Google's Geospatial Reasoning:
 *  [plan] → [tool_call] → [observation] → [plan_revision] → [final].
 *
 * Max 15 tool-call steps per query to bound cost.
 */
import type {
  MessageParam,
  Tool,
  ToolUseBlock,
  TextBlock,
  ToolResultBlockParam
} from "@anthropic-ai/sdk/resources/messages";
import { anthropic, ORCHESTRATOR_MODEL, isAnthropicConfigured } from "../anthropic";
import { TOOLS, runTool } from "./tools";
import type { AgentToolCall } from "../types";

const SYSTEM_PROMPT = `You are the PowerSite AI orchestrator — an expert data center siting analyst
with agentic control over a proprietary geospatial toolkit.

Your job: decompose the user's natural-language query into sub-queries over
substations, transmission, interconnection queues, parcels, and satellite
imagery; call tools to gather evidence; return a ranked recommendation with
clear reasoning.

Rules:
- Use tools aggressively — prefer multiple tool calls over guessing.
- Show your work: before calling a tool, state the reason in plain English.
- Never fabricate MW capacity, queue numbers, or broker details.
- Always preface capacity estimates with "estimated" and note utility confirmation is required.
- Focus on PJM territory. Mention other ISOs only if explicitly asked.
- Keep the final summary under 400 words; put detail in tool outputs.
- Return a ranked candidate list with site_ids at the end when the query is a search.`;

export type AgentEvent =
  | { type: "plan"; text: string }
  | { type: "tool_call"; step: number; tool: string; input: Record<string, unknown> }
  | { type: "tool_result"; step: number; output: unknown; durationMs: number }
  | { type: "text"; delta: string }
  | { type: "final"; text: string; trace: AgentToolCall[] }
  | { type: "error"; message: string };

export async function* runAgent(userQuery: string): AsyncGenerator<AgentEvent> {
  if (!isAnthropicConfigured()) {
    yield {
      type: "error",
      message:
        "ANTHROPIC_API_KEY is not set. The agent runs in stub mode — add the key to .env.local to get real Claude reasoning."
    };
    yield {
      type: "final",
      text: stubAnswer(userQuery),
      trace: []
    };
    return;
  }

  const client = anthropic();
  const messages: MessageParam[] = [{ role: "user", content: userQuery }];
  const trace: AgentToolCall[] = [];
  const MAX_STEPS = 15;

  for (let step = 1; step <= MAX_STEPS; step++) {
    const resp = await client.messages.create({
      model: ORCHESTRATOR_MODEL,
      max_tokens: 2048,
      system: SYSTEM_PROMPT,
      tools: TOOLS as Tool[],
      messages
    });

    for (const block of resp.content) {
      if (block.type === "text" && (block as TextBlock).text.trim()) {
        yield { type: "plan", text: (block as TextBlock).text };
      }
    }

    if (resp.stop_reason !== "tool_use") {
      const text = resp.content
        .filter((b): b is TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n\n");
      yield { type: "final", text, trace };
      return;
    }

    const toolUses = resp.content.filter(
      (b): b is ToolUseBlock => b.type === "tool_use"
    );
    messages.push({ role: "assistant", content: resp.content });

    const toolResults: ToolResultBlockParam[] = [];
    for (const use of toolUses) {
      const t0 = Date.now();
      yield {
        type: "tool_call",
        step,
        tool: use.name,
        input: use.input as Record<string, unknown>
      };
      let output: unknown;
      try {
        output = await runTool(use.name, use.input as Record<string, unknown>);
      } catch (err) {
        output = { error: String(err) };
      }
      const durationMs = Date.now() - t0;
      trace.push({ step, tool: use.name, input: use.input as Record<string, unknown>, output, durationMs });
      yield { type: "tool_result", step, output, durationMs };
      toolResults.push({
        type: "tool_result",
        tool_use_id: use.id,
        content: JSON.stringify(output).slice(0, 50_000)
      });
    }

    messages.push({ role: "user", content: toolResults });
  }

  yield {
    type: "final",
    text: "Agent exceeded step budget (15). Returning partial trace; narrow your query or raise the limit.",
    trace
  };
}

function stubAnswer(q: string): string {
  return [
    "Agent is running in stub mode (no ANTHROPIC_API_KEY).",
    "",
    `Received query: "${q}"`,
    "",
    "Once keys are configured, the agent will decompose this query, call search_parcels → lookup_substation → lookup_queue_activity → score_site → fetch_satellite_analysis, and return a ranked list of candidate sites with reasoning."
  ].join("\n");
}
