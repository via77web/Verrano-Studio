import { PageHeader } from "@/components/ui/primitives";
import { MediaLibrary } from "@/components/library/media-library";

export const metadata = { title: "Media library" };

export default function MediaPage() {
  return (
    <div className="px-8 py-7">
      <PageHeader title="Media library" description="Uploads, generated clips, logos, audio and exports for this workspace. Files are private and served through short-lived signed links." />
      <MediaLibrary />
    </div>
  );
}
