import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Configure non-production branches (ci, dev-*, preview/*) to stay cheap.
  branch: (branch) => {
    // Don't touch existing branches; only apply policy when creating new ones.
    if (branch.exists) return {};

    // ci branch: keep it permanent but small compute
    if (branch.name === "ci") {
      return {
        postgres: {
          computeSettings: {
            autoscalingLimitMinCu: 0.25,
            autoscalingLimitMaxCu: 1,
            suspendTimeout: "5m",
          },
        },
      };
    }

    // dev-* / preview-* branches: auto-expire after 3 days, minimal compute
    if (branch.name.startsWith("dev-") || branch.name.startsWith("preview-")) {
      return {
        ttl: "3d",
        postgres: {
          computeSettings: {
            autoscalingLimitMinCu: 0.25,
            autoscalingLimitMaxCu: 1,
            suspendTimeout: "5m",
          },
        },
      };
    }

    return {};
  },
});
