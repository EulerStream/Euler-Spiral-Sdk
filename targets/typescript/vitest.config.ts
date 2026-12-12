import {defineConfig} from "vitest/config";

export default defineConfig(
    {
        test: {
            environment: "node",
            include: ["test/**/*.spec.ts"],
            // These run in Chromium: vitest.browser.config.ts
            exclude: ["test/browser/**"],
        },
    },
);
