import {afterEach, describe, expect, it} from "vitest";
import {ClientCloseCode, SpiralErrorCode, TikTokClientCloseCode} from "@eulerstream/euler-spiral-sdk/browser";
import {TikTokSpiralClient} from "@eulerstream/euler-spiral-sdk/legacy";
import {
    GatewayKey,
    GatewayRoom,
    LEGACY_AGENT_ID,
    LEGACY_GIFT_ID,
    NATIVE_COMMENT,
    RAW_PUSH_FRAME,
    REFUSAL_REASON,
    ROOM_END_REASON,
} from "./mock-gateway-contract";
import {createKey, fetchCloses, gatewayHost, nextClose} from "./support";

let client: TikTokSpiralClient | undefined;

afterEach(() => {
    client?.close();
    client = undefined;
});

function open(uniqueId: string, jwtKey: string = GatewayKey.VALID, rawMessages: boolean = false): TikTokSpiralClient {

    client = new TikTokSpiralClient(
        {
            uniqueId,
            jwtKey,
            features: {
                rawMessages,
            },
        },
        {
            hostname: gatewayHost,
        },
    );

    return client;

}

describe("TikTokSpiralClient in a browser", () => {
    it("connects with the legacy query and emits single events and bundles under their type", async () => {
        const connected = open(GatewayRoom.CHAT);
        const types: string[] = [];
        const comments: string[] = [];
        const agents: string[] = [];
        const gifts: number[] = [];
        connected.on(
            "message",
            (event) => types.push(event.type),
        );
        connected.on(
            "WebcastChatMessage",
            (data) => comments.push(data.comment),
        );
        connected.on(
            "tiktok.connect",
            (data) => agents.push(data.agentId),
        );
        connected.on(
            "WebcastGiftMessage",
            (data) => gifts.push(data.giftId),
        );

        await connected.connect();

        await expect.poll(() => types).toEqual(["WebcastChatMessage", "tiktok.connect", "WebcastGiftMessage"]);
        expect(comments).toEqual([NATIVE_COMMENT]);
        expect(agents).toEqual([LEGACY_AGENT_ID]);
        expect(gifts).toEqual([LEGACY_GIFT_ID]);
        expect(connected.transport.url.host).toBe(gatewayHost);
        expect(connected.transport.url.host).not.toBe(location.host);
        expect(connected.transport.url.searchParams.get("uniqueId")).toBe(GatewayRoom.CHAT);
        expect(connected.transport.url.searchParams.get("jwtKey")).toBe(GatewayKey.VALID);
        expect(connected.transport.url.searchParams.get("features.bundleEvents")).toBe("true");
    });

    it("emits TikTok's push frames as bytes beside the JSON events when rawMessages is on", async () => {
        const connected = open(
            GatewayRoom.CHAT,
            GatewayKey.VALID,
            true,
        );
        const frames: number[][] = [];
        const errors: SpiralErrorCode[] = [];
        connected.on(
            "raw",
            (frame) => frames.push(Array.from(frame)),
        );
        connected.on(
            "error",
            (error) => errors.push(error.code),
        );

        await connected.connect();

        await expect.poll(() => frames).toEqual([RAW_PUSH_FRAME]);
        expect(errors).toEqual([]);
    });

    it("closes from the client, which the gateway sees as a normal close", async () => {
        const key = createKey();
        const connected = open(
            GatewayRoom.CHAT,
            key,
        );
        await connected.connect();
        const closed = nextClose(connected);

        connected.close();

        expect(await closed).toEqual(
            {
                code: ClientCloseCode.CLIENT_CLOSE_CODE_NORMAL,
                reason: "",
            },
        );
        expect(connected.connected).toBe(false);
        await expect.poll(() => fetchCloses(key)).toEqual([{
            code: ClientCloseCode.CLIENT_CLOSE_CODE_NORMAL,
            reason: "",
        }]);
    });

    it("learns the code and reason of a connection the gateway refuses", async () => {
        const connected = open(
            GatewayRoom.CHAT,
            GatewayKey.REFUSED,
        );
        const closed = nextClose(connected);

        await connected.connect();

        expect(await closed).toEqual(
            {
                code: ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH,
                reason: REFUSAL_REASON,
            },
        );
        expect(connected.connected).toBe(false);
    });

    it("learns the code and reason when the gateway closes because the stream ended", async () => {
        const connected = open(GatewayRoom.ENDED);
        const types: string[] = [];
        connected.on(
            "message",
            (event) => types.push(event.type),
        );
        const closed = nextClose(connected);

        await connected.connect();

        expect(await closed).toEqual(
            {
                code: TikTokClientCloseCode.TIKTOK_CLIENT_CLOSE_CODE_STREAM_END,
                reason: ROOM_END_REASON,
            },
        );
        expect(types).toEqual(["WebcastChatMessage", "tiktok.connect", "WebcastGiftMessage"]);
    });
});
