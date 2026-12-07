import type { AspectRatio, CameraMovement, Lens, LightingPreset, Transition, VisualStyle } from "@/lib/domain/cinematic";
import type { DirectorOutput } from "@/lib/domain/plan";

type Shot = DirectorOutput["scenes"][number]["shot"];

interface TemplateScene {
  title: string;
  purpose: string;
  share: number; // relative duration weight
  shot: Shot;
  camera: CameraMovement;
  lens: Lens;
  lighting: LightingPreset;
  visual: string; // may contain {subject} {brand}
  onScreen?: string;
  transition?: Transition;
}

export interface VideoTemplate {
  slug: string;
  name: string;
  category: string;
  description: string;
  durationS: number;
  aspectRatio: AspectRatio;
  style: VisualStyle;
  music: string;
  scenes: TemplateScene[];
}

const s = (title: string, purpose: string, share: number, shot: Shot, camera: CameraMovement, lens: Lens, lighting: LightingPreset, visual: string, onScreen = "", transition: Transition = "crossfade"): TemplateScene =>
  ({ title, purpose, share, shot, camera, lens, lighting, visual, onScreen, transition });

const TRANSFORM_SCENES = [
  s("Before: establishing", "Show the outdated space honestly", 2, "establishing", "slow_push", "24mm", "natural_daylight", "Wide view of {subject} before renovation, dated surfaces, same camera position used for the after shot"),
  s("Before: surface detail", "Highlight wear on the surfaces being changed", 1.5, "detail", "macro", "100mm_macro", "natural_daylight", "Close detail of worn, dated surfaces of {subject}"),
  s("Installation", "Show skilled application of the new finish", 2, "medium", "handheld", "35mm", "warm_interior", "Installer's hands smoothing a new architectural finish onto {subject}, precise trimming at edges", "", "cut"),
  s("Material close-up", "Sell the quality of the new material", 1.5, "detail", "macro", "100mm_macro", "commercial_product", "Macro of the new surface texture on {subject}, crisp edges, realistic grain"),
  s("After: reveal", "The transformed space from the original angle", 2.5, "reveal", "dolly_out", "24mm", "natural_daylight", "Wide view of {subject} after transformation, identical geometry and camera position, only surfaces changed"),
  s("Brand close", "Logo, offer and call to action", 1.5, "wide", "static", "35mm", "soft_studio", "Calm final frame of the finished {subject} with clean negative space for branding", "{brand}", "fade_black"),
];

export const TEMPLATES: VideoTemplate[] = [
  {
    slug: "social-ad-15", name: "15-second social ad", category: "Social", description: "Hook, product, benefit, call to action.",
    durationS: 15, aspectRatio: "9:16", style: "lifestyle_advertising", music: "Upbeat modern track, punchy start",
    scenes: [
      s("Hook", "Stop the scroll", 1, "close_up", "dolly_in", "50mm", "golden_hour", "Striking close-up of {subject} in motion"),
      s("Benefit", "Show the key benefit", 1.2, "medium", "tracking", "35mm", "natural_daylight", "{subject} being used, showing its main benefit", "", "cut"),
      s("Call to action", "Drive action", 0.8, "wide", "static", "35mm", "soft_studio", "Clean hero shot of {subject}", "{brand}", "fade_black"),
    ],
  },
  {
    slug: "product-commercial-30", name: "30-second product commercial", category: "Product", description: "Premium product story.",
    durationS: 30, aspectRatio: "16:9", style: "product_photography", music: "Elegant minimal electronic",
    scenes: [
      s("Atmosphere", "Set the mood", 1, "establishing", "slow_push", "35mm", "dramatic_contrast", "Moody environment where {subject} will appear"),
      s("Hero reveal", "Reveal the product", 1.2, "reveal", "orbit", "85mm", "commercial_product", "{subject} revealed on a pedestal, light sweeping across it"),
      s("Details", "Craftsmanship", 1, "detail", "macro", "100mm_macro", "commercial_product", "Macro details of {subject} materials and finish"),
      s("In use", "Context of use", 1.2, "medium", "steadicam", "35mm", "natural_daylight", "Person using {subject} naturally"),
      s("Close", "Brand and CTA", 0.8, "wide", "static", "50mm", "soft_studio", "Hero shot of {subject} with negative space", "{brand}", "fade_black"),
    ],
  },
  {
    slug: "corporate-brand-film-60", name: "60-second corporate brand film", category: "Corporate", description: "Who we are, what we do, why it matters.",
    durationS: 60, aspectRatio: "16:9", style: "corporate_documentary", music: "Inspiring cinematic build",
    scenes: [
      s("Opening", "Establish the world", 1, "establishing", "drone", "24mm", "golden_hour", "Aerial establishing shot of {subject} headquarters and city"),
      s("People", "Human connection", 1, "medium", "steadicam", "35mm", "natural_daylight", "Team collaborating at {subject}"),
      s("Craft", "Expertise", 1, "detail", "macro", "100mm_macro", "soft_studio", "Close-up of skilled work at {subject}"),
      s("Customers", "Impact", 1, "medium", "tracking", "50mm", "warm_interior", "Happy customers of {subject}"),
      s("Scale", "Ambition", 1, "wide", "crane", "24mm", "cool_cinematic", "Wide view of {subject} operations at scale"),
      s("Vision", "Future", 1, "wide", "slow_push", "35mm", "golden_hour", "Leader looking out over the city, optimistic"),
      s("Close", "Brand", 0.8, "wide", "static", "50mm", "soft_studio", "Calm brand backdrop", "{brand}", "fade_black"),
    ],
  },
  { slug: "architectural-wrap", name: "Architectural wrapping transformation", category: "Transformation", description: "Before, installation, after reveal for vinyl wrapping.", durationS: 30, aspectRatio: "16:9", style: "architectural_photography", music: "Confident modern beat", scenes: TRANSFORM_SCENES },
  { slug: "kitchen-reveal", name: "Kitchen renovation reveal", category: "Transformation", description: "Kitchen cabinet resurfacing reveal.", durationS: 30, aspectRatio: "16:9", style: "luxury_commercial", music: "Warm acoustic build", scenes: TRANSFORM_SCENES },
  { slug: "before-after", name: "Before-and-after transformation", category: "Transformation", description: "Generic transformation story.", durationS: 20, aspectRatio: "9:16", style: "photorealistic", music: "Build and drop at reveal", scenes: TRANSFORM_SCENES.filter((_, i) => i !== 3) },
  {
    slug: "signage-showcase", name: "Commercial signage showcase", category: "Showcase", description: "Signage from street to detail.", durationS: 20, aspectRatio: "16:9", style: "architectural_photography", music: "Urban electronic",
    scenes: [
      s("Street", "Context", 1, "establishing", "tracking", "24mm", "golden_hour", "Street view approaching the storefront with {subject}"),
      s("Signage", "Hero", 1.2, "medium", "dolly_in", "35mm", "night_ambient", "{subject} illuminated at dusk"),
      s("Detail", "Quality", 0.8, "detail", "macro", "100mm_macro", "night_ambient", "Close detail of lettering edges and finish"),
      s("Close", "Brand", 0.6, "wide", "static", "35mm", "night_ambient", "Storefront wide", "{brand}", "fade_black"),
    ],
  },
  {
    slug: "vehicle-branding", name: "Vehicle branding showcase", category: "Showcase", description: "Fleet wrap reveal.", durationS: 20, aspectRatio: "16:9", style: "cinematic_realism", music: "Driving rhythm",
    scenes: [
      s("Drive-by", "Motion", 1, "wide", "tracking", "35mm", "golden_hour", "Wrapped van {subject} driving along a coastal road"),
      s("Orbit", "Full livery", 1.2, "medium", "orbit", "35mm", "overcast", "Slow orbit around parked {subject} showing full wrap"),
      s("Detail", "Finish", 0.8, "detail", "macro", "100mm_macro", "overcast", "Macro of wrap edges and gloss finish"),
      s("Close", "Brand", 0.6, "wide", "static", "50mm", "golden_hour", "Vehicle parked with sunset", "{brand}", "fade_black"),
    ],
  },
  {
    slug: "real-estate-walkthrough", name: "Real estate walkthrough", category: "Real estate", description: "Exterior to interior tour.", durationS: 45, aspectRatio: "16:9", style: "architectural_photography", music: "Light piano and strings",
    scenes: [
      s("Exterior", "Kerb appeal", 1, "establishing", "drone", "24mm", "golden_hour", "Aerial approach to {subject}"),
      s("Entry", "Welcome", 1, "medium", "steadicam", "24mm", "natural_daylight", "Gliding through the front door of {subject}"),
      s("Living", "Lifestyle", 1, "wide", "pan_right", "14mm", "natural_daylight", "Bright living room of {subject}"),
      s("Kitchen", "Hero room", 1, "wide", "dolly_in", "24mm", "warm_interior", "Kitchen of {subject}"),
      s("Bedroom", "Comfort", 1, "wide", "slow_push", "24mm", "warm_interior", "Main bedroom of {subject}"),
      s("Outdoor", "Lifestyle", 1, "wide", "crane", "24mm", "golden_hour", "Garden or terrace of {subject} at sunset"),
      s("Close", "Agent CTA", 0.7, "wide", "static", "35mm", "golden_hour", "Front facade at dusk", "{brand}", "fade_black"),
    ],
  },
  {
    slug: "luxury-launch", name: "Luxury product launch", category: "Product", description: "Slow, dramatic reveal.", durationS: 30, aspectRatio: "16:9", style: "luxury_commercial", music: "Dark orchestral pulse",
    scenes: [
      s("Darkness", "Tension", 1, "close_up", "slow_push", "85mm", "dramatic_contrast", "Light slowly catching the silhouette of {subject}"),
      s("Reveal", "Hero", 1.4, "reveal", "orbit", "85mm", "commercial_product", "{subject} fully revealed, reflections gliding over surfaces"),
      s("Details", "Craft", 1, "detail", "macro", "100mm_macro", "commercial_product", "Precise details of {subject}"),
      s("Close", "Launch CTA", 0.8, "wide", "static", "50mm", "soft_studio", "{subject} on black", "{brand}", "fade_black"),
    ],
  },
  {
    slug: "restaurant-promo", name: "Restaurant promotional video", category: "Hospitality", description: "Food, ambience, people.", durationS: 30, aspectRatio: "9:16", style: "lifestyle_advertising", music: "Warm jazzy groove",
    scenes: [
      s("Ambience", "Mood", 1, "establishing", "slow_push", "24mm", "warm_interior", "Warm interior of {subject} restaurant in the evening"),
      s("Kitchen", "Craft", 1, "medium", "handheld", "35mm", "dramatic_contrast", "Chef plating a signature dish at {subject}", "", "cut"),
      s("Dish", "Hero food", 1.2, "detail", "macro", "100mm_macro", "commercial_product", "Macro of the signature dish, steam rising"),
      s("Guests", "Social proof", 1, "medium", "steadicam", "35mm", "warm_interior", "Guests laughing at a table at {subject}"),
      s("Close", "Book now", 0.7, "wide", "static", "35mm", "warm_interior", "Restaurant facade at night", "{brand}", "fade_black"),
    ],
  },
  {
    slug: "testimonial", name: "Customer testimonial", category: "Corporate", description: "Customer story with b-roll.", durationS: 30, aspectRatio: "16:9", style: "corporate_documentary", music: "Gentle piano",
    scenes: [
      s("Portrait", "Meet the customer", 1, "medium", "static", "85mm", "soft_studio", "Customer seated for interview, speaking naturally about {subject}"),
      s("B-roll", "Their world", 1, "wide", "steadicam", "35mm", "natural_daylight", "Customer at their workplace using {subject}"),
      s("Result", "Outcome", 1, "medium", "slow_push", "50mm", "natural_daylight", "Customer smiling, results of {subject} visible"),
      s("Close", "CTA", 0.6, "wide", "static", "35mm", "soft_studio", "Clean branded backdrop", "{brand}", "fade_black"),
    ],
  },
  {
    slug: "business-intro", name: "Business introduction", category: "Corporate", description: "Short intro to a business.", durationS: 20, aspectRatio: "1:1", style: "cinematic_realism", music: "Friendly upbeat",
    scenes: [
      s("Where", "Location", 1, "establishing", "drone", "24mm", "golden_hour", "Exterior of {subject}"),
      s("What", "Offer", 1, "medium", "tracking", "35mm", "natural_daylight", "Team at {subject} serving a customer"),
      s("Close", "CTA", 0.6, "wide", "static", "35mm", "soft_studio", "Storefront", "{brand}", "fade_black"),
    ],
  },
  {
    slug: "instagram-reel", name: "Instagram Reel", category: "Social", description: "Fast vertical cuts.", durationS: 15, aspectRatio: "9:16", style: "lifestyle_advertising", music: "Trending-style beat",
    scenes: [
      s("Hook", "Grab attention", 1, "close_up", "handheld", "35mm", "golden_hour", "Dynamic close-up of {subject}", "", "cut"),
      s("Moment", "Story", 1, "medium", "tracking", "35mm", "natural_daylight", "{subject} in an energetic moment", "", "cut"),
      s("Payoff", "Satisfying finish", 1, "wide", "dolly_out", "24mm", "golden_hour", "Satisfying final reveal of {subject}", "{brand}", "fade_black"),
    ],
  },
  {
    slug: "youtube-ad", name: "YouTube advertisement", category: "Social", description: "Skippable-ad structure.", durationS: 30, aspectRatio: "16:9", style: "cinematic_realism", music: "Bold build",
    scenes: [
      s("Hook (0–5 s)", "Earn the view before skip", 1, "close_up", "dolly_in", "50mm", "dramatic_contrast", "Arresting opening image of {subject}"),
      s("Problem", "Relatable tension", 1, "medium", "handheld", "35mm", "overcast", "Person frustrated by the problem {subject} solves"),
      s("Solution", "Product in action", 1.2, "medium", "steadicam", "35mm", "natural_daylight", "{subject} solving the problem effortlessly"),
      s("Proof", "Result", 1, "wide", "crane", "24mm", "golden_hour", "Happy outcome thanks to {subject}"),
      s("Close", "CTA", 0.8, "wide", "static", "35mm", "soft_studio", "{subject} hero", "{brand}", "fade_black"),
    ],
  },
  {
    slug: "cinematic-story", name: "Cinematic storytelling", category: "Story", description: "Three-act short.", durationS: 45, aspectRatio: "21:9", style: "cinematic_realism", music: "Emotive score",
    scenes: [
      s("Act I: world", "Setup", 1, "establishing", "crane", "24mm", "golden_hour", "Sweeping establishing shot of the world of {subject}"),
      s("Act I: character", "Protagonist", 1, "close_up", "slow_push", "85mm", "natural_daylight", "Protagonist of {subject} lost in thought"),
      s("Act II: challenge", "Conflict", 1, "medium", "handheld", "35mm", "dramatic_contrast", "Protagonist facing the challenge"),
      s("Act II: effort", "Struggle", 1, "wide", "tracking", "35mm", "cool_cinematic", "Protagonist pushing forward"),
      s("Act III: resolution", "Payoff", 1, "wide", "drone", "24mm", "golden_hour", "Triumphant resolution of {subject}"),
      s("End card", "Brand", 0.6, "wide", "static", "50mm", "golden_hour", "Quiet final frame", "{brand}", "fade_black"),
    ],
  },
];

export function getTemplate(slug: string): VideoTemplate | undefined {
  return TEMPLATES.find((t) => t.slug === slug);
}

/**
 * Deterministic (non-AI) storyboard from a template. Used when no AI Director key is configured
 * or when the user explicitly starts from a template. Clearly marked source: "template".
 */
export function planFromTemplate(t: VideoTemplate, opts: { subject: string; brand?: string; brief: string; targetSeconds: number }): DirectorOutput {
  const total = t.scenes.reduce((a, x) => a + x.share, 0);
  const fill = (v: string) => v.replaceAll("{subject}", opts.subject || "the subject").replaceAll("{brand}", opts.brand ?? "");
  return {
    concept: opts.brief || t.description,
    target_audience: "Defined by the user",
    objective: t.description,
    story_structure: t.scenes.map((x) => x.title).join(" → "),
    visual_direction: `${t.name}: ${t.style.replace(/_/g, " ")}`,
    style: t.style,
    colour_grading: "Natural, brand-consistent grade",
    emotional_direction: "Confident and aspirational",
    sound_design: "Subtle ambience matched to each scene",
    music_direction: t.music,
    call_to_action: opts.brand ? `Contact ${opts.brand}` : "Get in touch",
    visual_bible: { palette: [], materials: [], environment: fill("{subject}"), subjects: [opts.subject], continuity_rules: ["same camera position for before and after shots"] },
    scenes: t.scenes.map((x) => ({
      title: x.title,
      purpose: x.purpose,
      duration_seconds: (x.share / total) * opts.targetSeconds,
      shot: x.shot,
      camera_movement: x.camera,
      lens: x.lens,
      lighting: x.lighting,
      visual_description: fill(x.visual),
      generation_prompt: fill(x.visual),
      negative_prompt: "",
      voiceover: "",
      on_screen_text: fill(x.onScreen ?? ""),
      transition_out: x.transition ?? "crossfade",
      uses_reference_image: /before|after/i.test(x.title),
    })),
  };
}
