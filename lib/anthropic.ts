import Anthropic from "@anthropic-ai/sdk";

let _client: Anthropic | null = null;

export function anthropic(): Anthropic {
  if (!_client) {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
    _client = new Anthropic({ apiKey: key });
  }
  return _client;
}

export const ORCHESTRATOR_MODEL = "claude-opus-4-7";
export const SECONDARY_MODEL = "claude-sonnet-4-6";

export const isAnthropicConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);
