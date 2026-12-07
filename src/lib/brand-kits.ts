import { z } from "zod";

const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use #RRGGBB colours");
export const BrandKitSchema = z.object({
  name: z.string().trim().min(1).max(120),
  primaryLogoAssetId: z.uuid().nullable().default(null),
  secondaryLogoAssetId: z.uuid().nullable().default(null),
  iconAssetId: z.uuid().nullable().default(null),
  primaryColors: z.array(Hex).max(6).default([]),
  secondaryColors: z.array(Hex).max(6).default([]),
  fontHeading: z.string().max(80).nullable().default(null),
  fontBody: z.string().max(80).nullable().default(null),
  toneOfVoice: z.string().max(1000).nullable().default(null),
  guidelines: z.string().max(5000).nullable().default(null),
  website: z.string().max(200).nullable().default(null),
  contactDetails: z.string().max(300).nullable().default(null),
  tagline: z.string().max(200).nullable().default(null),
  defaultCta: z.string().max(200).nullable().default(null),
  watermark: z.object({ enabled: z.boolean(), position: z.enum(["top-left", "top-right", "bottom-left", "bottom-right"]), opacity: z.number().min(0).max(1) }).default({ enabled: false, position: "bottom-right", opacity: 0.8 }),
});

export function kitToRow(b: z.infer<typeof BrandKitSchema>) {
  return {
    name: b.name, primary_logo_asset_id: b.primaryLogoAssetId, secondary_logo_asset_id: b.secondaryLogoAssetId, icon_asset_id: b.iconAssetId,
    primary_colors: b.primaryColors, secondary_colors: b.secondaryColors, font_heading: b.fontHeading, font_body: b.fontBody,
    tone_of_voice: b.toneOfVoice, guidelines: b.guidelines, website: b.website, contact_details: b.contactDetails,
    tagline: b.tagline, default_cta: b.defaultCta, watermark: b.watermark,
  };
}

