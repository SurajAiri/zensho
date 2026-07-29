import Image from "next/image";
import { Container } from "@/components/ui/container";

export function Footer() {
  return (
    <footer className="border-t border-white/8 py-10">
      <Container className="flex flex-col items-center justify-between gap-4 sm:flex-row">
        <div className="flex items-center gap-2">
          <Image
            src="/logo.png"
            alt="Zensho"
            width={18}
            height={18}
            className="rounded-[4px] opacity-80"
          />
          <span className="text-sm text-muted-foreground">
            Zensho — a desktop video editor.
          </span>
        </div>
        <p className="font-mono text-[0.7rem] text-muted-foreground/70">
          Electron · FastAPI · your hardware
        </p>
      </Container>
    </footer>
  );
}
