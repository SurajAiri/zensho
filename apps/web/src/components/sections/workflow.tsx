"use client";

import { motion, type Variants } from "framer-motion";
import { AudioLines, FileEdit, FileOutput } from "lucide-react";
import { Container, Eyebrow } from "@/components/ui/container";

const steps = [
  {
    n: "01",
    icon: AudioLines,
    title: "Drop in your footage",
    body: "Import a screencast or facecam. Zensho extracts just the audio track and sends that off for transcription — every word comes back with a timestamp in seconds.",
    tag: "00:00 → transcribe",
  },
  {
    n: "02",
    icon: FileEdit,
    title: "The AI drafts a rough cut",
    body: "An LLM reads the transcript and marks the stutters, silences and rambling for removal — then you review its calls as plain text, not a scrub bar.",
    tag: "draft 1 → your review",
  },
  {
    n: "03",
    icon: FileOutput,
    title: "Export a real timeline",
    body: "Send a fully-formed .otio timeline straight into DaVinci Resolve or Premiere Pro. Every cut, clip and gap carries over — nothing gets baked in.",
    tag: "cut.otio → NLE",
  },
];

const cardVariants: Variants = {
  hidden: { opacity: 0, y: 24 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, delay: i * 0.12, ease: [0.22, 1, 0.36, 1] },
  }),
};

export function Workflow() {
  return (
    <section id="workflow" className="py-24 sm:py-32">
      <Container>
        <div className="mb-14 max-w-2xl">
          <Eyebrow>The loop</Eyebrow>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
            Three passes. You only do the last one.
          </h2>
          <p className="mt-4 text-muted-foreground">
            Zensho splits editing into what a machine is good at and what a
            person is good at — transcription and pattern-matching go to the AI,
            taste stays with you.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-3">
          {steps.map((step, i) => (
            <motion.div
              key={step.n}
              custom={i}
              variants={cardVariants}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, margin: "-80px" }}
              className="group relative flex flex-col rounded-2xl border border-white/8 bg-card/40 p-6 transition-colors hover:border-signal/30"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-muted-foreground">
                  {step.n}
                </span>
                <step.icon className="size-4 text-signal" />
              </div>
              <h3 className="mt-5 text-lg font-medium tracking-tight">
                {step.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {step.body}
              </p>
              <span className="mt-6 inline-block w-fit rounded-full border border-white/8 bg-black/20 px-2.5 py-1 font-mono text-[0.65rem] text-muted-foreground">
                {step.tag}
              </span>

              {i < steps.length - 1 && (
                <div
                  aria-hidden
                  className="absolute top-1/2 -right-3 hidden h-px w-5 -translate-y-1/2 bg-gradient-to-r from-white/15 to-transparent sm:block"
                />
              )}
            </motion.div>
          ))}
        </div>
      </Container>
    </section>
  );
}
