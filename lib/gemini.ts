import { GoogleGenerativeAI } from "@google/generative-ai";

let _client: GoogleGenerativeAI | null = null;

export function gemini(): GoogleGenerativeAI {
  if (!_client) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error("GEMINI_API_KEY is not set");
    _client = new GoogleGenerativeAI(key);
  }
  return _client;
}

export const IMAGERY_MODEL = "gemini-2.5-pro";

export const isGeminiConfigured = () => Boolean(process.env.GEMINI_API_KEY);
