"use client";

import { motion } from "framer-motion";
import { Apple, ArrowRight, MonitorCog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Container } from "@/components/ui/container";

export function DownloadCta() {
  return (
    <section id="download" className="py-24 sm:py-32">
      <Container>
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="relative overflow-hidden rounded-3xl border border-white/10 bg-card/50 px-6 py-16 text-center sm:px-16"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute top-0 left-1/2 h-[300px] w-[600px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-signal/15 blur-[120px]"
          />
          <div className="relative">
            <Badge variant="outline" className="font-mono">
              v0 · early access
            </Badge>
            <h2 className="mx-auto mt-6 max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">
              Install it like software, because it is software.
            </h2>
            <p className="mx-auto mt-4 max-w-md text-muted-foreground">
              No browser tab, no upload progress bar, no waiting on someone
              else&apos;s render farm. Just your footage and your editor.
            </p>

            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button
                size="lg"
                className="h-11 w-full bg-signal px-6 text-sm font-medium text-signal-foreground hover:bg-signal/85 sm:w-auto"
                render={
                  <a
                    href="https://github.com/surajairi/zensho"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Apple data-icon="inline-start" />
                    Download for macOS
                  </a>
                }
              />
              <Button
                size="lg"
                variant="outline"
                className="h-11 w-full px-6 text-sm font-medium sm:w-auto"
                render={
                  <a
                    href="https://github.com/surajairi/zensho"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MonitorCog data-icon="inline-start" />
                    Download for Windows
                  </a>
                }
              />
            </div>

            <a
              href="https://github.com/surajairi/zensho"
              className="mt-6 inline-flex items-center gap-1 text-[0.83rem] text-muted-foreground transition-colors hover:text-foreground"
            >
              Or build it from source
              <ArrowRight className="size-3.5" />
            </a>
          </div>
        </motion.div>
      </Container>
    </section>
  );
}
