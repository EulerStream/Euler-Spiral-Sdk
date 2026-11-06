import type {WebcastGiftMessage} from "tiktok-live-proto-full-types/v3";
import {afterEach, describe, expect, expectTypeOf, it, vi} from "vitest";
import {ConnectionMode, type SpiralEvent, type TikTokWebcastMessage, SpiralClientEvent} from "../src/common";
import {SpiralWsClient} from "../src/common";
import {buildEvent, gatewayContext, startMockGateway, type MockGateway} from "./support/mock-gateway";

const GIFT = {
    giftId: "5655",
    repeatCount: 3,
};

let gateway: MockGateway | undefined;
let client: SpiralWsClient | undefined;

afterEach(async () => {
    client?.close();
    client = undefined;
    await gateway?.stop();
    gateway = undefined;
    vi.unstubAllEnvs();
});

async function connect(): Promise<SpiralWsClient> {
    gateway = await startMockGateway();
    client = new SpiralWsClient(
        {
            mode: ConnectionMode.MULTIPLEXED,
            auth: {
                apiKey: "k",
            },
        },
        {
            hostname: new URL(gateway.url).host,
        },
    );
    await client.connect();
    return client;
}

describe("TikTok's own messages", () => {

    it("are events under their own names, with every field TikTok has", async () => {
        const connected = await connect();
        const gifts: SpiralEvent[] = [];
        connected.on(SpiralClientEvent.TIKTOK_GIFT, (event) => {
            expectTypeOf(event.payload.giftId).toEqualTypeOf<WebcastGiftMessage["giftId"]>();
            gifts.push(event);
        });

        gateway!.push(buildEvent(
            "TikTokGiftEvent",
            GIFT,
        ));

        await vi.waitFor(() => expect(gifts).toEqual([{
            type: "TikTokGiftEvent",
            context: gatewayContext,
            payload: GIFT,
        }]));
    });

    it("are emitted too when one is what a global event was made from", async () => {
        const connected = await connect();
        const seen: string[] = [];
        const frames: string[] = [];
        connected.on(
            "frame",
            (event) => frames.push(event.type),
        );
        connected.on(
            SpiralClientEvent.GLOBAL_GIFT_SENT,
            (event) => seen.push(`${event.type} ${event.payload.tiktok?.method}`),
        );
        connected.on(
            SpiralClientEvent.TIKTOK_GIFT,
            (event) => seen.push(`${event.type} ${event.payload.giftId}`),
        );

        gateway!.push(buildEvent(
            "GlobalGiftSentEvent",
            {
                tiktok: {
                    method: "TikTokGiftEvent",
                    msgId: "7",
                    payload: GIFT,
                },
            },
        ));

        await vi.waitFor(() => expect(seen).toEqual(["GlobalGiftSentEvent TikTokGiftEvent", "TikTokGiftEvent 5655"]));
        expect(frames).toEqual(["GlobalGiftSentEvent"]);
    });

    it("are never unknown, even one newer than this version of the package", async () => {
        const connected = await connect();
        const unknown: string[] = [];
        const frames: string[] = [];
        connected.on(
            "unknown",
            (event) => unknown.push(event.type),
        );
        connected.on(
            "frame",
            (event) => frames.push(event.type),
        );

        gateway!.push(buildEvent(
            "TikTokBrandNewEvent",
            {},
        ));

        await vi.waitFor(() => expect(frames).toEqual(["TikTokBrandNewEvent"]));
        expect(unknown).toEqual([]);
    });

    it("say which one they are by their method, which narrows the payload", () => {
        const read = (message: TikTokWebcastMessage): string | undefined => {

            if (message.method === SpiralClientEvent.TIKTOK_GIFT) {
                expectTypeOf(message.payload.giftId).toEqualTypeOf<WebcastGiftMessage["giftId"]>();
                return String(message.payload.giftId);
            }

            return undefined;

        };

        expect(read(
            {
                method: "TikTokGiftEvent",
                payload: GIFT,
            } as unknown as TikTokWebcastMessage,
        )).toBe("5655");
    });

});
