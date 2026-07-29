"use client";

import { useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { AlignLeft, Rows3, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { Container, Eyebrow } from "@/components/ui/container";

const views = [
  {
    id: "segment",
    label: "Segment view",
    icon: Rows3,
    src: "/screenshots/editor-segment-view.png",
    caption:
      "Every take broken into segments with its own status — kept, cut, or flagged for a second look.",
  },
  {
    id: "paragraph",
    label: "Paragraph view",
    icon: AlignLeft,
    src: "/screenshots/editor-paragraph-view.png",
    caption:
      "Read the transcript like a document. Strike a sentence, and the clip underneath it goes with it.",
  },
] as const;

export function EditorShowcase() {
  const [active, setActive] = useState<(typeof views)[number]["id"]>("segment");
  const activeView = views.find((v) => v.id === active)!;

  return (
    <section id="editor" className="py-24 sm:py-32">
      <Container>
        <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
          <div>
            <Eyebrow>Human review</Eyebrow>
            <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
              Edit the transcript.
              <br />
              Watch the timeline follow.
            </h2>
            <p className="mt-4 text-muted-foreground">
              The AI&apos;s cut is a first draft, not a verdict. Split a
              segment, restore a trimmed clip, or rewrite a line — Zensho
              keeps the text and the footage in lockstep so editing reads
              like proofreading.
            </p>

            <div className="mt-8 flex flex-col gap-2">
              {views.map((view) => (
                <button
                  key={view.id}
                  onClick={() => setActive(view.id)}
                  className={cn(
                    "flex items-start gap-3 rounded-xl border p-4 text-left transition-colors",
                    active === view.id
                      ? "border-signal/40 bg-signal/[0.06]"
                      : "border-white/8 bg-transparent hover:border-white/16"
                  )}
                >
                  <view.icon
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      active === view.id ? "text-signal" : "text-muted-foreground"
                    )}
                  />
                  <div>
                    <p className="text-sm font-medium">{view.label}</p>
                    <p className="mt-1 text-[0.83rem] text-muted-foreground">
                      {view.caption}
                    </p>
                  </div>
                </button>
              ))}
            </div>

            <div className="mt-6 flex items-center gap-2 rounded-xl border border-white/8 bg-card/40 px-4 py-3">
              <Sparkles className="size-3.5 shrink-0 text-signal" />
              <p className="text-[0.8rem] text-muted-foreground">
                Split, merge, or restore any segment — the AI&apos;s pass is
                always fully reversible.
              </p>
            </div>
          </div>

          <div className="relative">
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-card/40 shadow-2xl shadow-black/40">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeView.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                >
                  <Image
                    src={activeView.src}
                    alt={`Zensho editor — ${activeView.label}`}
                    width={1458}
                    height={918}
                    className="h-auto w-full"
                    priority={activeView.id === "segment"}
                  />
                </motion.div>
              </AnimatePresence>
            </div>
            <div
              aria-hidden
              className="pointer-events-none absolute -inset-6 -z-10 rounded-[2rem] bg-signal/10 blur-3xl"
            />
          </div>
        </div>
      </Container>
    </section>
  );
}
