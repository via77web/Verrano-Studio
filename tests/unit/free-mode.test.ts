import { afterEach, describe, expect, it, vi } from "vitest";

describe("free local mode", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  it("never registers online providers or the AI Director, even with keys set", async () => {
    vi.stubEnv("VERRANO_FREE_LOCAL", "true");
    vi.stubEnv("FAL_KEY", "would-be-paid");
    vi.stubEnv("ANTHROPIC_API_KEY", "would-be-paid");
    const reg = await import("@/lib/providers/registry");
    expect(reg.getProviders().map((p) => p.id)).toEqual(["ltx", "local", "dev"]);
    expect(reg.availableModelCapabilities().some((m) => m.providerId === "fal")).toBe(false);
    const dir = await import("@/lib/director/director");
    expect(dir.directorConfigured()).toBe(false);
  });
  it("keeps fal.ai available when free mode is off", async () => {
    vi.stubEnv("VERRANO_FREE_LOCAL", "");
    vi.stubEnv("FAL_KEY", "k");
    const reg = await import("@/lib/providers/registry");
    expect(reg.getProviders().map((p) => p.id)).toContain("fal");
  });
});
