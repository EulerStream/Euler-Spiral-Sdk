import {defineConfig, type Rolldown} from "tsdown";

// TikTok's types are a package of their own, copied into ours so that a customer installs one. They are of the
// decoded message, which has bytes; the JSON a client is sent has those as base64.
const TIKTOK_TYPES = "tiktok-live-proto-full-types";

// Built into server.js, its only user, so that nobody installs a protobuf library for a page
const PROTOBUF = "@bufbuild/protobuf";

const PAGE_ENTRIES = ["browser", "legacy"];
const NOT_FOR_A_PAGE = /src\/server\/|@grpc\/|@bufbuild\//;

// Fails the build when anything a page loads reaches gRPC. A type check cannot tell: gRPC's types bring Node's with them.
const keepPagesClean: Rolldown.Plugin = {
    name: "keep-pages-clean",
    generateBundle(_options, bundle) {

        const visit = (fileName: string, seen: Set<string>): void => {
            const chunk = bundle[fileName];

            if (seen.has(fileName) || chunk?.type !== "chunk") {
                return;
            }

            seen.add(fileName);

            for (const id of [...chunk.moduleIds, ...chunk.imports]) {
                if (NOT_FOR_A_PAGE.test(id)) {
                    this.error(`A page would load ${id}, by way of ${fileName}. Only src/server may use it.`);
                }
            }

            chunk.imports.forEach((imported) => visit(
                imported,
                seen,
            ));
        };

        for (const chunk of Object.values(bundle)) {
            if (chunk.type === "chunk" && PAGE_ENTRIES.includes(chunk.name)) {
                visit(
                    chunk.fileName,
                    new Set(),
                );
            }
        }

    },
};

export default defineConfig(
    {
        entry: {
            browser: "src/browser/index.ts",
            legacy: "src/legacy/index.ts",
            server: "src/server/index.ts",
        },
        outDir: "dist",
        platform: "neutral",
        format: ["esm"],
        dts: {
            tsconfig: "tsconfig.test.json",
        },
        deps: {
            onlyBundle: [TIKTOK_TYPES, PROTOBUF],
        },
        plugins: [
            keepPagesClean,
            {
                name: "bytes-as-base64",
                transform: {
                    order: "pre",
                    handler: (code, id) => (id.includes(TIKTOK_TYPES) ? code.replaceAll(
                        "Uint8Array",
                        "string",
                    ) : undefined),
                },
            },
        ],
        clean: true,
        outExtensions: () => (
            {
                js: ".js",
                dts: ".d.ts",
            }
        ),
    },
);
