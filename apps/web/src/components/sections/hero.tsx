"use client";

import { motion, type Variants } from "framer-motion";
import { ArrowRight, Download, Laptop } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { HeroTimeline } from "@/components/sections/hero-timeline";

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 18 },
  show: (i: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.55, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] },
  }),
};

export function Hero() {
  return (
    <section
      id="top"
      className="relative overflow-hidden pt-16 pb-20 sm:pt-24 sm:pb-28"
    >
      {/* Ambient glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-[-10%] left-1/2 h-[560px] w-[900px] -translate-x-1/2 rounded-full bg-signal/10 blur-[140px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-grain"
      />

      <Container className="relative">
        <div className="flex flex-col items-center text-center">
          <motion.div
            variants={fadeUp}
            initial="hidden"
            animate="show"
            custom={0}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1"
          >
            <Laptop className="size-3.5 text-signal" />
            <span className="font-mono text-[0.7rem] tracking-wide text-foreground/80">
              A native desktop app — your footage never uploads
            </span>
          </motion.div>

          <motion.h1
            variants={fadeUp}
            initial="hidden"
            animate="show"
            custom={1}
            className="max-w-3xl text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-6xl"
          >
            Your rough cut,
            <br />
            <span className="text-signal">assembled while you get coffee.</span>
          </motion.h1>

          <motion.p
            variants={fadeUp}
            initial="hidden"
            animate="show"
            custom={2}
            className="mt-6 max-w-xl text-base text-muted-foreground sm:text-lg"
          >
            Zensho transcribes your footage, cuts the dead air and false starts
            with AI, and hands the decisions back to you as text you can edit —
            then exports a real timeline your NLE already speaks.
          </motion.p>

          <motion.div
            variants={fadeUp}
            initial="hidden"
            animate="show"
            custom={3}
            className="mt-9 flex flex-col items-center gap-3 sm:flex-row"
          >
            <Button
              size="lg"
              className="h-11 bg-signal px-6 text-sm font-medium text-signal-foreground hover:bg-signal/85"
              render={
                <a href="#download">
                  <Download data-icon="inline-start" />
                  Download for macOS &amp; Windows
                </a>
              }
            />
            <Button
              size="lg"
              variant="outline"
              className="h-11 px-6 text-sm font-medium"
              render={
                <a href="#editor">
                  See the editor
                  <ArrowRight data-icon="inline-end" />
                </a>
              }
            />
          </motion.div>

          <motion.p
            variants={fadeUp}
            initial="hidden"
            animate="show"
            custom={4}
            className="mt-4 font-mono text-[0.7rem] text-muted-foreground"
          >
            Free while in beta · Bring your own API keys · No account required
            to edit
          </motion.p>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="relative mx-auto mt-16 max-w-3xl"
        >
          <HeroTimeline />
        </motion.div>
      </Container>
    </section>
  );
}
