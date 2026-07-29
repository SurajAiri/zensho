"use client";

import { motion } from "framer-motion";
import {
  Cloud,
  HardDrive,
  KeyRound,
  Laptop,
  Lock,
  Type,
} from "lucide-react";
import { Container, Eyebrow } from "@/components/ui/container";

const facts = [
  {
    icon: HardDrive,
    title: "Your media never leaves your drive",
    body: "Zensho reads video straight off your disk. There's no upload step, no cloud render queue, no copy sitting on someone else's storage.",
  },
  {
    icon: Type,
    title: "Only audio and text travel",
    body: "The extracted audio track goes to Deepgram for transcription, and the resulting text goes to your chosen LLM for the rough-cut pass. The video file itself never leaves your disk.",
  },
  {
    icon: KeyRound,
    title: "Bring your own keys",
    body: "Connect your own OpenAI, Anthropic or Deepgram account. No proprietary subscription, no middleman logging your usage.",
  },
  {
    icon: Lock,
    title: "A native app, not a tab",
    body: "Built on Electron with a local FastAPI backend bound to 127.0.0.1 — it behaves like the desktop software it is, not a website wearing an app icon.",
  },
];

export function PrivacySection() {
  return (
    <section id="privacy" className="relative overflow-hidden py-24 sm:py-32">
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-1/2 h-[500px] w-[800px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--rec)]/[0.06] blur-[140px]"
      />
      <Container className="relative">
        <div className="mx-auto mb-16 max-w-2xl text-center">
          <Eyebrow accent="rec" className="mx-auto justify-center">
            Why desktop, not web
          </Eyebrow>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
            A 40GB project has no business
            <br />
            going through a browser upload bar.
          </h2>
          <p className="mt-4 text-muted-foreground">
            Zensho installs like a real application because video editing is
            a real, heavy, local task. Here&apos;s exactly what does and
            doesn&apos;t leave your machine.
          </p>
        </div>

        <div className="mx-auto max-w-3xl">
          <LocalVsCloudDiagram />
        </div>

        <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {facts.map((fact, i) => (
            <motion.div
              key={fact.title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.5, delay: i * 0.08 }}
              className="rounded-2xl border border-white/8 bg-card/40 p-5"
            >
              <fact.icon className="size-4 text-[var(--rec)]" />
              <h3 className="mt-4 text-sm font-medium">{fact.title}</h3>
              <p className="mt-2 text-[0.83rem] leading-relaxed text-muted-foreground">
                {fact.body}
              </p>
            </motion.div>
          ))}
        </div>
      </Container>
    </section>
  );
}

function LocalVsCloudDiagram() {
  return (
    <div className="rounded-2xl border border-white/8 bg-card/30 p-6 sm:p-8">
      <div className="grid gap-8 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
        {/* Local machine */}
        <div className="flex flex-col items-center text-center">
          <div className="relative flex size-16 items-center justify-center rounded-2xl border border-[var(--rec)]/30 bg-[var(--rec)]/10">
            <Laptop className="size-7 text-[var(--rec)]" />
          </div>
          <p className="mt-3 text-sm font-medium">Your machine</p>
          <p className="mt-1 font-mono text-[0.65rem] text-muted-foreground">
            video · audio · project files
          </p>
        </div>

        {/* Connection */}
        <div className="flex flex-col items-center gap-2 py-2 sm:py-0">
          <div className="hidden h-px w-16 bg-gradient-to-r from-[var(--rec)]/60 to-muted-foreground/20 sm:block" />
          <div className="block h-10 w-px bg-gradient-to-b from-[var(--rec)]/60 to-muted-foreground/20 sm:hidden" />
          <span className="whitespace-nowrap rounded-full border border-white/10 bg-black/30 px-2.5 py-1 font-mono text-[0.62rem] text-foreground/70">
            audio track + transcript text
          </span>
          <div className="hidden h-px w-16 bg-gradient-to-l from-signal/50 to-muted-foreground/20 sm:block" />
          <div className="block h-10 w-px bg-gradient-to-t from-signal/50 to-muted-foreground/20 sm:hidden" />
        </div>

        {/* Cloud LLM */}
        <div className="flex flex-col items-center text-center">
          <div className="relative flex size-16 items-center justify-center rounded-2xl border border-signal/25 bg-signal/[0.08]">
            <Cloud className="size-7 text-signal" />
          </div>
          <p className="mt-3 text-sm font-medium">Your providers</p>
          <p className="mt-1 font-mono text-[0.65rem] text-muted-foreground">
            Deepgram · OpenAI · Anthropic
          </p>
        </div>
      </div>

      <div className="mt-8 flex items-center justify-center gap-2 border-t border-white/8 pt-6">
        <span className="size-1.5 rounded-full bg-[var(--rec)] animate-rec-pulse" />
        <p className="font-mono text-[0.68rem] text-muted-foreground">
          video file: never sent · audio + transcript only, for processing
        </p>
      </div>
    </div>
  );
}
