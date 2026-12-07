import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No incremental cache needed: every studio page is dynamic and per-user.
export default defineCloudflareConfig({});
