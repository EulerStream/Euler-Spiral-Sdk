import {describe, expect, it} from "vitest";
import {SpiralClient, SpiralSseClient, SpiralWsClient} from "@eulerstream/euler-spiral-sdk/browser";
import {TikTokSpiralClient} from "@eulerstream/euler-spiral-sdk/legacy";

const ENTRY_POINTS = ["browser", "legacy"];
const NODE_GLOBALS = ["process", "Buffer", "global", "require", "setImmediate"];

function loadedPaths(): string[] {
    return performance.getEntriesByType("resource").map((entry) => new URL(entry.name).pathname);
}

describe("the package's entry points in a browser", () => {
    it("resolve to the package's built files, and load nothing of gRPC", () => {
        const loaded = loadedPaths();

        expect([SpiralClient, SpiralWsClient, SpiralSseClient, TikTokSpiralClient].map((exported) => typeof exported)).toEqual(["function", "function", "function", "function"]);
        expect(loaded).toEqual(expect.arrayContaining(ENTRY_POINTS.map((entry) => `/dist/${entry}.js`)));
        expect(loaded.filter((path) => /\/src\/|\/dist\/server|grpc|protobuf/.test(path))).toEqual([]);
    });

    it("run in a page that has no Node globals", () => {
        expect(NODE_GLOBALS.filter((name) => name in globalThis)).toEqual([]);
    });

    it("share one copy of the client they extend", () => {
        expect(Object.getPrototypeOf(SpiralWsClient)).toBe(SpiralClient);
        expect(Object.getPrototypeOf(SpiralSseClient)).toBe(SpiralClient);
    });
});
