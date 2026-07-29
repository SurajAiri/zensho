"use client";

import { memo, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Scissors } from "lucide-react";

// A scripted "take" — the kind of rambling raw dialogue Zensho is built to
// clean up. Segments marked `cut: true` are the silences, false starts and
// filler Zensho's AI pass removes; the rest is what survives to the timeline.
const TAKE = [
  { text: "Okay so— ", cut: false },
  { text: "um, let me just, ", cut: true },
  { text: "start that again. ", cut: true },
  { text: "Welcome back to the channel. ", cut: false },
  { text: "Today, uh, today we're gonna ", cut: true },
  { text: "we're building a lamp from scratch, ", cut: false },
  { text: "no wait, sorry, ", cut: true },
  { text: "walnut and brass, start to finish. ", cut: false },
  { text: "like i said before, ", cut: true },
  { text: "First thing we do is rough-cut the base. ", cut: false },
] as const;

const TOTAL_FRAMES = 24 * 14; // ~14s of footage at 24fps for the readout

function frameToTimecode(frame: number) {
  const fps = 24;
  const totalSeconds = Math.floor(frame / fps);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const f = frame % fps;
  const pad = (n: number, len = 2) => n.toString().padStart(len, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}:${pad(f)}`;
}

// Deterministic pseudo-random waveform bar heights (stable between
// server and client render — no Math.random at module scope).
function makeWaveform(seed: number, count: number) {
  const bars: number[] = [];
  let x = seed;
  for (let i = 0; i < count; i++) {
    x = (x * 9301 + 49297) % 233280;
    const r = x / 233280;
    bars.push(0.18 + r * 0.82);
  }
  return bars;
}

export function HeroTimeline() {
  const [cutIndex, setCutIndex] = useState(-1);
  const waveform = useMemo(() => makeWaveform(7, 90), []);

  // Advance which transcript segments have been "reviewed" by the AI cutter.
  useEffect(() => {
    const id = setInterval(() => {
      setCutIndex((i) => (i + 1 >= TAKE.length ? -1 : i + 1));
    }, 900);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="relative w-full">
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-card/60 backdrop-blur-sm">
        {/* Title bar */}
        <div className="flex items-center justify-between border-b border-white/8 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-[var(--rec)] animate-rec-pulse" />
            <span className="font-mono text-[0.7rem] tracking-wide text-muted-foreground">
              lamp-build-take-04.mov
            </span>
          </div>
          <div className="flex items-center gap-3">
            <DraftBadge />
            <TimecodeReadout />
          </div>
        </div>

        {/* Transcript being cut */}
        <div className="px-5 pt-5 pb-4 sm:px-7 sm:pt-6">
          <p className="font-mono text-[0.65rem] tracking-[0.18em] text-muted-foreground uppercase mb-3">
            Transcript · AI review pass
          </p>
          <p className="text-base sm:text-lg leading-relaxed text-foreground/90">
            {TAKE.map((segment, i) => {
              const reviewed = i <= cutIndex;
              const shouldCut = segment.cut && reviewed;
              return (
                <motion.span
                  key={i}
                  animate={
                    shouldCut
                      ? { opacity: 0.28, filter: "blur(0.2px)" }
                      : { opacity: 1, filter: "blur(0px)" }
                  }
                  transition={{ duration: 0.35 }}
                  className={shouldCut ? "line-through decoration-signal/70" : ""}
                >
                  {segment.text}
                </motion.span>
              );
            })}
          </p>
        </div>

        {/* Waveform timeline */}
        <div className="relative border-t border-white/8 bg-black/20 px-5 py-5 sm:px-7">
          <div className="flex h-16 items-end gap-[3px]">
            {waveform.map((h, i) => {
              const segmentIdx = Math.floor((i / waveform.length) * TAKE.length);
              const seg = TAKE[Math.min(segmentIdx, TAKE.length - 1)];
              const reviewed = segmentIdx <= cutIndex;
              const isCut = seg.cut && reviewed;
              return (
                <motion.div
                  key={i}
                  className="w-full rounded-[1px]"
                  animate={{
                    height: `${h * 100}%`,
                    backgroundColor: isCut
                      ? "color-mix(in oklch, var(--muted-foreground), transparent 70%)"
                      : "var(--signal)",
                    opacity: isCut ? 0.35 : 0.9,
                  }}
                  transition={{ duration: 0.4 }}
                />
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-mono text-[0.65rem] text-muted-foreground">
              <Scissors className="size-3" />
              <span>{TAKE.filter((s) => s.cut).length} silences flagged for removal</span>
            </div>
            <div className="flex items-center gap-1.5 font-mono text-[0.65rem] text-muted-foreground">
              <span className="size-1.5 rounded-full bg-[var(--rec)]" />
              <span>video file stays on disk</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function DraftBadge() {
  return (
    <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-signal/25 bg-signal/10 px-2 py-0.5 font-mono text-[0.65rem] text-signal">
      rough cut · draft 2
    </span>
  );
}

// Isolated so its 24fps tick only re-renders this small readout, not the
// whole timeline card (transcript, waveform bars, etc.).
const TimecodeReadout = memo(function TimecodeReadout() {
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setFrame((f) => (f + 1) % TOTAL_FRAMES);
    }, 1000 / 24);
    return () => clearInterval(id);
  }, []);

  return (
    <span className="font-mono-tight font-mono text-xs text-foreground/80 tabular-nums">
      {frameToTimecode(frame)}
    </span>
  );
});
