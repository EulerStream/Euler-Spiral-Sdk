import {defineConfig} from "tsdown";

export default defineConfig(
    {
        entry: {
            index: "src/index.ts",
        },
        outDir: "dist",
        platform: "neutral",
        format: ["esm"],
        dts: true,
        clean: true,
        outExtensions: () => (
            {
                js: ".js",
                dts: ".d.ts",
            }
        ),
    },
);
