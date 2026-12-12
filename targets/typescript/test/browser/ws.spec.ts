import {afterEach, describe, expect, it} from "vitest";
import {
    ClientCloseCode,
    ConnectionMode,
    Platform,
    PlatformName,
    SubscribeCommandResponseCode,
    SubscriptionsCommandResponseCode,
    TikTokClientCloseCode,
    UnsubscribeCommandResponseCode,
    type WsTransportOptions,
    type SpiralWsParameters,
    SpiralClientEvent,
} from "@eulerstream/euler-spiral-sdk/browser";
import {SpiralWsClient} from "@eulerstream/euler-spiral-sdk/browser";
import {
    CHAT_TEXT,
    GatewayKey,
    GatewayRoom,
    LARGE_TEXT_LENGTH,
    NATIVE_COMMENT,
    REFUSAL_REASON,
    ROOM_END_REASON,
} from "./mock-gateway-contract";
import {createKey, fetchCloses, gatewayHost, nextClose, NO_STATUS_CLOSE_CODE} from "./support";


let client: SpiralWsClient | undefined;

afterEach(() => {
    client?.close();
    client = undefined;
});

function multiplexed(jwtKey: string = GatewayKey.VALID): SpiralWsParameters {
    return {
        mode: ConnectionMode.MULTIPLEXED,
        auth: {
            jwtKey,
        },
    };
}

function open(config: SpiralWsParameters, options: WsTransportOptions = {}): SpiralWsClient {

    client = new SpiralWsClient(
        config,
        {
            hostname: gatewayHost,
            ...options,
        },
    );

    return client;

}

// The socket the page gives the SDK, noting what each message arrived as and what was sent
function recordingSocket(received: string[], sent: unknown[] = []): typeof WebSocket {
    return class RecordingWebSocket extends WebSocket {

        constructor(url: string | URL) {
            super(url);
            this.addEventListener(
                "message",
                (event) => received.push((event.data as object).constructor.name),
            );
        }

        public override send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
            sent.push(data);
            super.send(data);
        }

    };
}

function recordTexts(connected: SpiralWsClient): string[] {

    const texts: string[] = [];
    connected.on(
        SpiralClientEvent.GLOBAL_MESSAGE_SENT,
        (frame) => texts.push(frame.payload.text),
    );

    return texts;

}

describe("SpiralWsClient in a browser", () => {
    it("connects to a gateway on another origin, with the JWT in the URL", async () => {
        const connected = open(multiplexed());

        await connected.connect();

        expect(connected.connected).toBe(true);
        expect(connected.transport.url.protocol).toBe("ws:");
        expect(connected.transport.url.host).toBe(gatewayHost);
        expect(connected.transport.url.host).not.toBe(location.host);
        expect(connected.transport.url.searchParams.get("auth.jwtKey")).toBe(GatewayKey.VALID);
    });

    it("subscribes, in JSON text both ways", async () => {
        const received: string[] = [];
        const sent: unknown[] = [];
        const connected = open(
            multiplexed(),
            {
                WebSocket: recordingSocket(
                    received,
                    sent,
                ),
            },
        );
        const texts = recordTexts(connected);

        await connected.connect();
        const result = await connected.subscribe(
            Platform.PLATFORM_KICK,
            GatewayRoom.CHAT,
        );

        expect(result.code).toBe(SubscribeCommandResponseCode.SUBSCRIBE_RESPONSE_CODE_SUBSCRIBED);
        await expect.poll(() => texts).toEqual([CHAT_TEXT]);
        expect(received).toEqual(["String", "String"]);
        expect(sent.map((data) => typeof data)).toEqual(["string"]);
    });

    it("emits a TikTok message under its own name", async () => {
        const connected = open(multiplexed());
        const comments: string[] = [];
        connected.on(
            SpiralClientEvent.TIKTOK_CHAT_MESSAGE,
            (frame) => comments.push(frame.payload.content),
        );

        await connected.connect();
        await connected.subscribe(
            Platform.PLATFORM_TIKTOK,
            GatewayRoom.NATIVE,
        );

        await expect.poll(() => comments).toEqual([NATIVE_COMMENT]);
    });

    it("receives a 3 MiB frame and the one behind it", async () => {
        const connected = open(multiplexed());
        const texts = recordTexts(connected);

        await connected.connect();
        await connected.subscribe(
            Platform.PLATFORM_TWITCH,
            GatewayRoom.LARGE,
        );

        await expect.poll(() => texts.map((text) => text.length)).toEqual([LARGE_TEXT_LENGTH, CHAT_TEXT.length]);
    });

    it("lists its subscriptions, unsubscribes and lists none", async () => {
        const connected = open(multiplexed());

        await connected.connect();
        await connected.subscribe(
            Platform.PLATFORM_TWITCH,
            GatewayRoom.CHAT,
        );
        const listed = await connected.subscriptions();
        const unsubscribed = await connected.unsubscribe(
            Platform.PLATFORM_TWITCH,
            GatewayRoom.CHAT,
        );
        const listedAfter = await connected.subscriptions();

        expect(listed.code).toBe(SubscriptionsCommandResponseCode.SUBSCRIPTIONS_RESPONSE_CODE_LISTED);
        expect(listed.subscriptions).toMatchObject([{
            platform: Platform.PLATFORM_TWITCH,
            channel: GatewayRoom.CHAT,
        }]);
        expect(unsubscribed.code).toBe(UnsubscribeCommandResponseCode.UNSUBSCRIBE_RESPONSE_CODE_UNSUBSCRIBED);
        expect(listedAfter.subscriptions).toEqual([]);
    });

    it("closes from the client, which the gateway sees as a normal close", async () => {
        const key = createKey();
        const connected = open(multiplexed(key));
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

    it.each([
        ["a code below 3000 other than 1000", ClientCloseCode.CLIENT_CLOSE_CODE_SERVICE_RESTART, "restarting"],
        ["the unspecified code", ClientCloseCode.CLIENT_CLOSE_CODE_UNSPECIFIED, ""],
        ["a reason over 123 bytes", ClientCloseCode.CLIENT_CLOSE_CODE_NORMAL, "r".repeat(124)],
    ])("closes the socket all the same when the browser refuses to send %s", async (_name, code, reason) => {
        const key = createKey();
        const connected = open(multiplexed(key));
        await connected.connect();
        const closed = nextClose(connected);

        expect(() => connected.close(
            code,
            reason,
        )).not.toThrow();

        expect(await closed).toEqual(
            {
                code,
                reason,
            },
        );
        expect(connected.connected).toBe(false);
        await expect.poll(() => fetchCloses(key)).toEqual([{
            code: NO_STATUS_CLOSE_CODE,
            reason: "",
        }]);
    });

    it("learns the code and reason of a connection the gateway refuses", async () => {
        const connected = open(multiplexed(GatewayKey.REFUSED));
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

    it("learns the code and reason when the gateway closes a direct connection whose room ended", async () => {
        const connected = open(
            {
                mode: ConnectionMode.DIRECT,
                auth: {
                    jwtKey: GatewayKey.VALID,
                },
                platform: PlatformName.TWITCH,
                uniqueId: GatewayRoom.ENDED,
            },
        );
        const texts = recordTexts(connected);
        const closed = nextClose(connected);

        await connected.connect();

        expect(await closed).toEqual(
            {
                code: TikTokClientCloseCode.TIKTOK_CLIENT_CLOSE_CODE_STREAM_END,
                reason: ROOM_END_REASON,
            },
        );
        expect(texts).toEqual([CHAT_TEXT]);
        expect(connected.transport.url.pathname).toBe(`/twitch/@${GatewayRoom.ENDED}`);
    });

});
