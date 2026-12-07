export interface VariationDTO {
  id: string; asset_id: string | null; model_id: string; prompt: string; review: "pending" | "approved" | "rejected"; created_at: string;
  media_assets: { duration_ms: number | null; width: number | null; height: number | null; generation_metadata: Record<string, unknown> | null } | null;
}
export interface SceneDTO {
  id: string; position: number; title: string; duration_ms: number; mode: "text_to_video" | "image_to_video";
  visual_description: string; prompt: string; negative_prompt: string; camera: { movement?: string; lens?: string; shot?: string };
  lighting: string | null; style: string | null; voiceover: string | null; on_screen_text: string | null; transition: string;
  model_id: string | null; first_frame_asset_id: string | null; last_frame_asset_id: string | null; reference_asset_ids: string[];
  selected_variation_id: string | null; locked_elements: string[]; scene_variations: VariationDTO[];
}
export interface JobDTO {
  id: string; scene_id: string; variation_id: string; model_id: string; status: string; stage: string | null; provider_status: string | null;
  queue_position: number | null; estimated_cost_micros: number; actual_cost_micros: number | null; error_code: string | null;
  error_message: string | null; created_at: string; completed_at: string | null;
}
export interface ProjectDTO {
  id: string; workspace_id: string; name: string; brief: string; target_duration_s: number; aspect_ratio: string; quality_tier: string;
  default_model_id: string | null; brand_kit_id: string | null; plan: PlanDTO | null; plan_status: string;
  visual_bible: { palette?: string[]; materials?: string[]; environment?: string; subjects?: string[]; continuity_rules?: string[]; locked?: string[]; structureLock?: boolean; transformation_notes?: string };
  spend_limit_micros: number | null;
}
export interface PlanDTO {
  concept: string; target_audience: string; objective: string; story_structure: string; visual_direction: string; style: string;
  colour_grading: string; emotional_direction: string; sound_design: string; music_direction: string; call_to_action: string; source: string; template_slug?: string;
}
export interface StatusDTO {
  project: ProjectDTO; scenes: SceneDTO[]; jobs: JobDTO[];
  balance: { balance_micros: number; spent_micros: number; reserved_micros: number } | null; projectCommittedMicros: number;
}
export const ACTIVE = new Set(["queued", "preparing", "generating", "processing", "rendering"]);
