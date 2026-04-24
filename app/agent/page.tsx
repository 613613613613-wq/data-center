"use client";

import { useState } from "react";
import { AgentChat } from "@/components/AgentChat";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function AgentPage() {
  const [_, setSites] = useState<number[]>([]);
  return (
    <div className="flex h-screen items-center justify-center bg-background">
      <div className="flex items-center gap-4">
        <Link
          href="/"
          className="rounded-md bg-secondary px-3 py-2 text-xs text-secondary-foreground"
        >
          <ArrowLeft size={12} className="mr-1 inline" /> Back to map
        </Link>
        <div className="text-xs text-muted-foreground">
          The agent panel is open on the right. Close it to return to this page.
        </div>
      </div>
      <AgentChat open onClose={() => {}} onSitesFromAgent={setSites} />
    </div>
  );
}
