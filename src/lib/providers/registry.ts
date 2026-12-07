import { DevProvider, devProviderAllowed } from "./dev";
import { FalProvider } from "./fal";
import type { ModelCapabilities, VideoProvider } from "./types";

let providers: VideoProvider[] | null = null;

export function getProviders(): VideoProvider[] {
  if (!providers) providers = [new FalProvider(), new DevProvider()];
  return providers;
}

export function getProvider(id: string): VideoProvider {
  const p = getProviders().find((x) => x.id === id);
  if (!p) throw new Error(`Unknown provider ${id}`);
  return p;
}

export function allModelCapabilities(): ModelCapabilities[] {
  return getProviders().flatMap((p) => p.models);
}

export function getModelCapabilities(modelId: string): ModelCapabilities | undefined {
  return allModelCapabilities().find((m) => m.modelId === modelId);
}

/** Models usable right now: provider configured; dev models only outside production. */
export function availableModelCapabilities(): ModelCapabilities[] {
  return getProviders()
    .filter((p) => p.isConfigured())
    .flatMap((p) => p.models)
    .filter((m) => !m.devOnly || devProviderAllowed());
}
