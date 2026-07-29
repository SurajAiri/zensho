import { Container } from "@/components/ui/container";

const stack = [
  "Deepgram transcription",
  "OpenAI · Anthropic · your keys",
  "OpenTimelineIO",
  "DaVinci Resolve",
  "Adobe Premiere Pro",
  "FFmpeg",
];

export function StackStrip() {
  return (
    <div className="border-y border-white/8 bg-card/30 py-5">
      <Container>
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="font-mono text-[0.68rem] tracking-[0.15em] text-muted-foreground uppercase">
            Runs on tools you already trust
          </p>
          <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            {stack.map((item) => (
              <li
                key={item}
                className="text-[0.8rem] text-foreground/70"
              >
                {item}
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </div>
  );
}
