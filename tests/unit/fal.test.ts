import { generateKeyPairSync, sign, createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { FalProvider, falAppPath } from "@/lib/providers/fal";
import { ProviderError } from "@/lib/providers/types";
import { verifyFalSignature } from "@/lib/security/fal-webhook";

describe("fal request mapping", () => {
  const p = new FalProvider("test-key", vi.fn());
  it("uses owner/app for status URLs", () => {
    expect(falAppPath("fal-ai/veo3.1/fast/image-to-video")).toBe("fal-ai/veo3.1");
    expect(() => falAppPath("bad")).toThrow(ProviderError);
  });
  it("maps Kling text-to-video", () => {
    expect(p.buildRequest({ modelId: "fal-ai/kling-video/v2.5-turbo/pro/text-to-video", prompt: "a", negativePrompt: "n", durationS: 10, aspectRatio: "4:5", resolution: "1080p", generateAudio: false }))
      .toEqual({ prompt: "a", negative_prompt: "n", duration: "10", aspect_ratio: "1:1" });
  });
  it("maps Kling image-to-video with tail image", () => {
    const b = p.buildRequest({ modelId: "fal-ai/kling-video/v2.5-turbo/pro/image-to-video", prompt: "a", durationS: 5, aspectRatio: "16:9", resolution: "1080p", generateAudio: false, firstFrameUrl: "https://x/a.png", lastFrameUrl: "https://x/b.png" });
    expect(b).toMatchObject({ image_url: "https://x/a.png", tail_image_url: "https://x/b.png", duration: "5" });
    expect(b).not.toHaveProperty("aspect_ratio");
  });
  it("maps Veo with string durations, audio flag and auto aspect for unsupported I2V ratios", () => {
    expect(p.buildRequest({ modelId: "fal-ai/veo3.1/fast", prompt: "a", durationS: 8, aspectRatio: "9:16", resolution: "4k", generateAudio: true, seed: 7 }))
      .toEqual({ prompt: "a", duration: "8s", resolution: "4k", generate_audio: true, seed: 7, aspect_ratio: "9:16" });
    expect(p.buildRequest({ modelId: "fal-ai/veo3.1/fast/image-to-video", prompt: "a", durationS: 4, aspectRatio: "1:1", resolution: "720p", generateAudio: false, firstFrameUrl: "https://x/a.png" }).aspect_ratio).toBe("auto");
  });
  it("requires an image for image-to-video", () => {
    expect(() => p.buildRequest({ modelId: "fal-ai/veo3.1/fast/image-to-video", prompt: "a", durationS: 4, aspectRatio: "16:9", resolution: "720p", generateAudio: false })).toThrow(/first frame/);
  });
  it("classifies HTTP errors and passes the webhook URL", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ request_id: "req-1" }), { status: 200 }))
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: "bad prompt" }), { status: 422 }));
    const fal = new FalProvider("k", fetchImpl as unknown as typeof fetch);
    const input = { modelId: "fal-ai/veo3.1/fast", prompt: "a", durationS: 4, aspectRatio: "16:9" as const, resolution: "720p" as const, generateAudio: false, webhookUrl: "https://hook.example/api/webhooks/fal" };
    expect(await fal.submit(input)).toEqual({ requestId: "req-1" });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://queue.fal.run/fal-ai/veo3.1/fast?fal_webhook=https%3A%2F%2Fhook.example%2Fapi%2Fwebhooks%2Ffal");
    expect(init.headers.Authorization).toBe("Key k");
    await expect(fal.submit(input)).rejects.toMatchObject({ kind: "recoverable", httpStatus: 503 });
    await expect(fal.submit(input)).rejects.toMatchObject({ kind: "permanent", httpStatus: 422 });
  });
});

describe("fal webhook signature", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const jwk = publicKey.export({ format: "jwk" }) as { kty: string; crv: string; x: string };
  const body = Buffer.from(JSON.stringify({ request_id: "r1", status: "OK" }));
  const now = 1_800_000_000;
  const mk = (ts = now, b = body) => {
    const msg = ["r1", "u1", String(ts), createHash("sha256").update(b).digest("hex")].join("\n");
    return { requestId: "r1", userId: "u1", timestamp: String(ts), signature: sign(null, Buffer.from(msg), privateKey).toString("hex") };
  };
  it("accepts a valid signature", () => expect(verifyFalSignature(body, mk(), [jwk], now)).toBe(true));
  it("rejects a tampered body", () => expect(verifyFalSignature(Buffer.from("{}"), mk(), [jwk], now)).toBe(false));
  it("rejects stale timestamps", () => expect(verifyFalSignature(body, mk(now - 301), [jwk], now)).toBe(false));
  it("rejects unknown keys and missing headers", () => {
    const other = generateKeyPairSync("ed25519").publicKey.export({ format: "jwk" }) as typeof jwk;
    expect(verifyFalSignature(body, mk(), [other], now)).toBe(false);
    expect(verifyFalSignature(body, { ...mk(), signature: null }, [jwk], now)).toBe(false);
  });
});
