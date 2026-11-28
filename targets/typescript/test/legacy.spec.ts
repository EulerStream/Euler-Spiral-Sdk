import type * as v2 from "tiktok-live-proto-full-types/v2";
import type * as v3 from "tiktok-live-proto-full-types/v3";
import {afterEach, describe, expect, expectTypeOf, it, vi} from "vitest";
import {SpiralErrorCode} from "../src/common";
import {createLegacyUrl, TikTokSpiralClient, type DecodedData} from "../src/legacy";
import {startMockGateway, type MockGateway} from "./support/mock-gateway";

let gateway: MockGateway | undefined;
let client: {close(): void} | undefined;

afterEach(async () => {
    client?.close();
    client = undefined;
    await gateway?.stop();
    gateway = undefined;
    vi.unstubAllEnvs();
});

describe("legacy URL", () => {
    it("flattens the options and every feature default onto the query string", () => {
        const url = createLegacyUrl(
            {
                uniqueId: "@user",
                apiKey: "k",
                features: {
                    schemaVersion: "v3",
                    bundleEvents: false,
                },
            },
        );

        expect(url.origin).toBe("wss://ws.eulerstream.com");
        expect(Object.fromEntries(url.searchParams)).toEqual(
            {
                "uniqueId": "@user",
                "apiKey": "k",
                "features.bundleEvents": "false",
                "features.rawMessages": "false",
                "features.normalizeUniqueId": "true",
                "features.schemaVersion": "v3",
                "features.includeRawBytes": "false",
                "features.useEnterpriseApi": "false",
                "features.webcastPlatform": "web",
                "features.enableTranscription": "false",
                "features.syntheticPresence": "false",
                "features.syntheticPresenceLeaveAfter": "300",
                "features.closeInactiveWebSocketAfter": "60",
            },
        );
    });
});

describe("TikTokSpiralClient", () => {
    it("connects with the legacy query and emits single events and bundles under their type", async () => {
        gateway = await startMockGateway();
        const connected = new TikTokSpiralClient(
            {
                uniqueId: "@user",
                apiKey: "k",
            },
            {
                hostname: new URL(gateway.url).host,
            },
        );
        client = connected;
        const chats: string[] = [];
        const agents: string[] = [];
        const gifts: unknown[] = [];
        const all: DecodedData<"v2">[] = [];
        connected.on("WebcastChatMessage", (data) => {
            expectTypeOf(data).toEqualTypeOf<v2.WebcastChatMessage>();
            chats.push(data.comment);
        });
        connected.on(
            "tiktok.connect",
            (data) => agents.push(data.agentId),
        );
        connected.on(
            "WebcastGiftMessage",
            (data) => gifts.push(data),
        );
        connected.on(
            "message",
            (event) => all.push(event),
        );

        await connected.connect();
        gateway.push(JSON.stringify(
            {
                type: "WebcastChatMessage",
                data: {
                    comment: "hi",
                },
            },
        ));
        gateway.push(JSON.stringify(
            {
                timestamp: 1,
                messages: [{
                    type: "tiktok.connect",
                    data: {
                        agentId: "deprecated-1",
                    },
                }, {
                    type: "WebcastGiftMessage",
                    data: {
                        giftId: 5655,
                    },
                }],
            },
        ));

        await vi.waitFor(() => expect(all).toHaveLength(3));
        expect(gateway.connectionUrls[0]).toContain("uniqueId=%40user&apiKey=k&features.bundleEvents=true");
        expect(chats).toEqual(["hi"]);
        expect(agents).toEqual(["deprecated-1"]);
        expect(gifts).toEqual([{
            giftId: 5655,
        }]);
        expect(connected.transport.url.protocol).toBe("ws:");
    });

    it("types the events with the schemaVersion feature", async () => {
        gateway = await startMockGateway();
        const connected = new TikTokSpiralClient(
            {
                uniqueId: "@user",
                features: {
                    schemaVersion: "v3",
                },
            },
            {
                hostname: new URL(gateway.url).host,
            },
        );
        client = connected;
        connected.on(
            "WebcastGiftMessage",
            (data) => expectTypeOf(data).toEqualTypeOf<v3.WebcastGiftMessage>(),
        );

        expect(connected.transport.url.searchParams.get("features.schemaVersion")).toBe("v3");
        expectTypeOf(connected).not.toHaveProperty("send");
        expectTypeOf(connected).not.toHaveProperty("subscribe");
    });

    it("emits binary frames as raw beside the JSON events when rawMessages is on", async () => {
        gateway = await startMockGateway();
        const connected = new TikTokSpiralClient(
            {
                uniqueId: "@user",
                features: {
                    rawMessages: true,
                },
            },
            {
                hostname: new URL(gateway.url).host,
            },
        );
        client = connected;
        const frames: Uint8Array[] = [];
        const messages: string[] = [];
        const agents: string[] = [];
        const errors: SpiralErrorCode[] = [];
        connected.on(
            "raw",
            (frame) => frames.push(frame),
        );
        connected.on(
            "message",
            (event) => messages.push(event.type),
        );
        connected.on(
            "tiktok.connect",
            (data) => agents.push(data.agentId),
        );
        connected.on(
            "error",
            (error) => errors.push(error.code),
        );

        await connected.connect();
        gateway.push(new Uint8Array([1, 2, 3]));
        gateway.push(JSON.stringify(
            {
                timestamp: 1,
                messages: [{
                    type: "tiktok.connect",
                    data: {
                        agentId: "deprecated-1",
                    },
                }],
            },
        ));

        await vi.waitFor(() => expect(agents).toEqual(["deprecated-1"]));
        expect(frames).toEqual([new Uint8Array([1, 2, 3])]);
        expect(messages).toEqual(["tiktok.connect"]);
        expect(errors).toEqual([]);
    });

    it("reports a binary or malformed frame as a DECODE error", async () => {
        gateway = await startMockGateway();
        const connected = new TikTokSpiralClient(
            {
                uniqueId: "@user",
            },
            {
                hostname: new URL(gateway.url).host,
            },
        );
        client = connected;
        const errors: SpiralErrorCode[] = [];
        connected.on(
            "error",
            (error) => errors.push(error.code),
        );

        await connected.connect();
        gateway.push(new Uint8Array([1, 2, 3]));
        gateway.push(JSON.stringify(
            {
                nope: true,
            },
        ));

        await vi.waitFor(() => expect(errors).toEqual([SpiralErrorCode.SPIRAL_ERROR_CODE_DECODE, SpiralErrorCode.SPIRAL_ERROR_CODE_DECODE]));
    });
});
