/**
 * Natural-language agent endpoint. Streams events via SSE.
 */
import { NextRequest } from "next/server";
import { runAgent } from "@/lib/agent/orchestrator";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({ query: z.string().min(3).max(2000) });

export async function POST(req: NextRequest) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 400,
      headers: { "content-type": "application/json" }
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (evt: string, data: unknown) =>
        controller.enqueue(encoder.encode(`event: ${evt}\ndata: ${JSON.stringify(data)}\n\n`));
      try {
        for await (const ev of runAgent(body.query)) emit(ev.type, ev);
      } catch (err) {
        emit("error", { message: String(err) });
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no"
    }
  });
}
