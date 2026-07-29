"use client";

import Image from "next/image";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Container } from "@/components/ui/container";
import { Monitor } from "lucide-react";

const links = [
  { href: "#workflow", label: "Workflow" },
  { href: "#editor", label: "Editor" },
  { href: "#export", label: "Export" },
  { href: "#privacy", label: "Privacy" },
];

export function Navbar() {
  return (
    <motion.header
      initial={{ y: -24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
      className="sticky top-0 z-50 w-full border-b border-white/8 bg-background/75 backdrop-blur-md"
    >
      <Container className="flex h-14 items-center justify-between">
        <a href="#top" className="flex items-center gap-2.5">
          <Image
            src="/logo.png"
            alt="Zensho"
            width={22}
            height={22}
            className="rounded-[5px]"
          />
          <span className="text-sm font-semibold tracking-tight">Zensho</span>
          <Badge variant="outline" size="sm" className="hidden font-mono sm:inline-flex">
            <Monitor className="size-3" />
            desktop app
          </Badge>
        </a>

        <nav className="hidden items-center gap-7 md:flex">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-[0.83rem] text-muted-foreground transition-colors hover:text-foreground"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="hidden sm:inline-flex"
            render={<a href="#privacy">How it stays local</a>}
          />
          <Button
            variant="default"
            size="sm"
            className="bg-signal text-signal-foreground hover:bg-signal/85"
            render={<a href="#download">Download</a>}
          />
        </div>
      </Container>
    </motion.header>
  );
}
