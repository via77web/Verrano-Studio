import { PageHeader } from "@/components/ui/primitives";
import { BrandKits } from "@/components/library/brand-kits";

export const metadata = { title: "Brand kits" };

export default function BrandKitsPage() {
  return (
    <div className="px-8 py-7 max-w-6xl">
      <PageHeader title="Brand kits" description="Logos, colours, fonts, tone and watermark settings. Attach a kit to a project and the AI Director, captions, end card and export watermark follow it." />
      <BrandKits />
    </div>
  );
}
