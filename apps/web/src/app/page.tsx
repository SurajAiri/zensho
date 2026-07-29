import { Navbar } from "@/components/sections/navbar";
import { Hero } from "@/components/sections/hero";
import { StackStrip } from "@/components/sections/stack-strip";
import { Workflow } from "@/components/sections/workflow";
import { EditorShowcase } from "@/components/sections/editor-showcase";
import { ExportSection } from "@/components/sections/export-section";
import { FeatureGrid } from "@/components/sections/feature-grid";
import { PrivacySection } from "@/components/sections/privacy-section";
import { DownloadCta } from "@/components/sections/download-cta";
import { Footer } from "@/components/sections/footer";

export default function Home() {
  return (
    <>
      <Navbar />
      <main className="flex-1">
        <Hero />
        <StackStrip />
        <Workflow />
        <EditorShowcase />
        <ExportSection />
        <FeatureGrid />
        <PrivacySection />
        <DownloadCta />
      </main>
      <Footer />
    </>
  );
}
