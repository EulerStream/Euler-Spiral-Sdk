import {existsSync} from "node:fs";
import {playwright} from "@vitest/browser-playwright";
import {chromium} from "playwright";
import {defineConfig} from "vitest/config";

// Playwright's own Chromium when it has been downloaded (`pnpm exec playwright install chromium`),
// otherwise the Chrome installed on the machine, so a run never downloads a browser by itself
const BUNDLED_CHROMIUM = existsSync(chromium.executablePath());
const INSTALLED_CHROME_CHANNEL = "chrome";

export default defineConfig(
    {
        test: {
            include: ["test/browser/*.spec.ts"],
            globalSetup: ["test/browser/gateway/browser-global-setup.ts"],
            browser: {
                enabled: true,
                headless: true,
                screenshotFailures: false,
                provider: playwright(
                    {
                        launchOptions: {
                            channel: BUNDLED_CHROMIUM ? undefined : INSTALLED_CHROME_CHANNEL,
                        },
                    },
                ),
                instances: [
                    {
                        browser: "chromium",
                    },
                ],
            },
        },
    },
);
