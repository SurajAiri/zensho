import { cn } from "@/lib/utils"

function Container({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("mx-auto w-full max-w-6xl px-6 md:px-10", className)}
      {...props}
    />
  )
}

function Eyebrow({
  className,
  children,
  accent = "signal",
  ...props
}: React.ComponentProps<"div"> & { accent?: "signal" | "rec" }) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 font-mono text-[0.7rem] tracking-[0.2em] text-muted-foreground uppercase",
        className
      )}
      {...props}
    >
      <span
        className={cn(
          "h-px w-4",
          accent === "rec" ? "bg-[var(--rec)]/70" : "bg-signal/70"
        )}
        aria-hidden
      />
      {children}
    </div>
  )
}

export { Container, Eyebrow }
