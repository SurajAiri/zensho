"use client";

import Image from "next/image";
import { motion } from "framer-motion";
import { FolderKanban, SlidersHorizontal, Zap } from "lucide-react";
import { Container, Eyebrow } from "@/components/ui/container";

export function FeatureGrid() {
  return (
    <section className="py-24 sm:py-32">
      <Container>
        <div className="mb-14 max-w-2xl">
          <Eyebrow>Around the edit</Eyebrow>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
            Everything a real project needs.
          </h2>
        </div>

        <div className="grid gap-5 lg:grid-cols-5">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.5 }}
            className="overflow-hidden rounded-2xl border border-white/8 bg-card/40 lg:col-span-3"
          >
            <div className="p-6 pb-0 sm:p-7 sm:pb-0">
              <FolderKanban className="size-4 text-signal" />
              <h3 className="mt-4 text-lg font-medium tracking-tight">
                Projects that hold every asset
              </h3>
              <p className="mt-2 max-w-md text-sm text-muted-foreground">
                Raw takes, generated transcripts, and exports live together
                in one project — organized the way you&apos;d organize a bin
                in any real NLE.
              </p>
            </div>
            <div className="mt-6 mask-fade-b overflow-hidden px-6 sm:px-7">
              <Image
                src="/screenshots/project-assets.png"
                alt="Zensho project assets panel"
                width={1466}
                height={928}
                className="h-auto w-full rounded-t-xl border border-white/10 border-b-0"
              />
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="overflow-hidden rounded-2xl border border-white/8 bg-card/40 lg:col-span-2"
          >
            <div className="p-6 pb-0 sm:p-7 sm:pb-0">
              <SlidersHorizontal className="size-4 text-signal" />
              <h3 className="mt-4 text-lg font-medium tracking-tight">
                Your models, your rules
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Set which transcription and LLM providers to use, tune how
                aggressively silences get trimmed, and store keys locally.
              </p>
            </div>
            <div className="mt-6 mask-fade-b overflow-hidden px-6 sm:px-7">
              <Image
                src="/screenshots/settings.png"
                alt="Zensho settings panel"
                width={1476}
                height={922}
                className="h-auto w-full rounded-t-xl border border-white/10 border-b-0"
              />
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.5, delay: 0.2 }}
            className="flex flex-col justify-between rounded-2xl border border-white/8 bg-gradient-to-br from-signal/[0.08] to-transparent p-6 sm:p-7 lg:col-span-5"
          >
            <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <Zap className="mt-1 size-4 shrink-0 text-signal" />
                <div>
                  <h3 className="text-lg font-medium tracking-tight">
                    Built for long-form, not just clips
                  </h3>
                  <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                    Screencasts, tutorials, podcasts-to-video — the rough-cut
                    pass scales to hour-long takes the same way it scales to
                    five minutes.
                  </p>
                </div>
              </div>
              <span className="whitespace-nowrap rounded-full border border-white/10 bg-black/20 px-3 py-1.5 font-mono text-[0.68rem] text-muted-foreground">
                queued · async · resumable
              </span>
            </div>
          </motion.div>
        </div>
      </Container>
    </section>
  );
}
