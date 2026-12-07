import { describe, expect, it } from "vitest";
import { CloudflareAiProvider, cfRequest, cfVideoUrl } from "@/lib/providers/cloudflare";

const input = { modelId: "lightricks/ltx-2-3-fast:image", prompt: "kitchen reveal", durationS: 6, aspectRatio: "9:16" as const, resolution: "1080p" as const, generateAudio: false, firstFrameUrl: "https://x.supabase.co/a.jpg" };

describe("Cloudflare Workers AI provider", () => {
  it("maps a scene to the Workers AI request", () => {
    expect(cfRequest(input)).toEqual({ model: "lightricks/ltx-2-3-fast", input: { prompt: "kitchen reveal", duration: 6, resolution: "1080x1920", fps: 24, generate_audio: false, image_uri: "https://x.supabase.co/a.jpg" } });
  });
  it("reads the video URL from wrapped or plain responses", () => {
    expect(cfVideoUrl({ result: { video: "https://v/1.mp4" }, success: true })).toBe("https://v/1.mp4");
    expect(cfVideoUrl({ video: "https://v/2.mp4" })).toBe("https://v/2.mp4");
    expect(cfVideoUrl({})).toBeNull();
  });
  it("calls the account endpoint with the token and classifies errors", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const ok = new CloudflareAiProvider("acc", "tok", (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify({ result: { video: "https://v/3.mp4" } })); }) as unknown as typeof fetch);
    expect(await ok.generate(input)).toBe("https://v/3.mp4");
    expect(calls[0].url).toBe("https://api.cloudflare.com/client/v4/accounts/acc/ai/run");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    const busy = new CloudflareAiProvider("acc", "tok", (async () => new Response(JSON.stringify({ errors: [{ message: "rate limited" }] }), { status: 429 })) as unknown as typeof fetch);
    await expect(busy.generate(input)).rejects.toMatchObject({ kind: "recoverable", code: "cf_429" });
    expect(new CloudflareAiProvider(undefined, undefined).isConfigured()).toBe(false);
  });
});
