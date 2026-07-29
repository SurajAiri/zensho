"use client";

import Image from "next/image";
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { Container, Eyebrow } from "@/components/ui/container";

const points = [
  "Strictly-compliant .otio timelines — the same interchange format professional pipelines use",
  "Opens straight into DaVinci Resolve or Adobe Premiere Pro with clips, gaps and cuts intact",
  "Nothing is baked in or rendered out — you keep full color, audio and effects control downstream",
];

export function ExportSection() {
  return (
    <section id="export" className="py-24 sm:py-32">
      <Container>
        <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
          <motion.div
            initial={{ opacity: 0, x: -24 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="order-2 overflow-hidden rounded-2xl border border-white/10 bg-card/40 lg:order-1"
          >
            <Image
              src="/screenshots/export.png"
              alt="Zensho export pipeline sending an OTIO timeline"
              width={1464}
              height={920}
              className="h-auto w-full"
            />
          </motion.div>

          <div className="order-1 lg:order-2">
            <Eyebrow>No dead end</Eyebrow>
            <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
              Finish the story where you always finish it.
            </h2>
            <p className="mt-4 text-muted-foreground">
              Zensho was never meant to replace your editing suite — it front-loads
              the tedious 80% so you land in Resolve or Premiere with a real,
              editable cut instead of a blank timeline.
            </p>

            <ul className="mt-7 space-y-3">
              {points.map((point) => (
                <li key={point} className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-signal/15">
                    <Check className="size-3 text-signal" />
                  </span>
                  <span className="text-sm text-muted-foreground">{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Container>
    </section>
  );
}
