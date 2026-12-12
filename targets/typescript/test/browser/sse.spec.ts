import {afterEach, describe, expect, it} from "vitest";
import {
    ClientCloseCode,
    ConnectionMode,
    PlatformName,
    SpiralErrorCode,
    TikTokClientCloseCode,
    WebcastPlatform,
    type SseTransportOptions,
    type SpiralSseParameters,
    SpiralClientEvent,
} from "@eulerstream/euler-spiral-sdk/browser";
import {SpiralSseClient} from "@eulerstream/euler-spiral-sdk/browser";
import {
    CHAT_TEXT,
    GatewayKey,
    GatewayRoom,
    LARGE_TEXT_LENGTH,
    NATIVE_COMMENT,
    REFUSAL_REASON,
    ROOM_END_REASON,
} from "./mock-gateway-contract";
import {gatewayHost, nextClose} from "./support";

let client: SpiralSseClient | undefined;

afterEach(() => {
    client?.close();
    client = undefined;
});

function twitchRoom(uniqueId: string, jwtKey: string = GatewayKey.VALID): SpiralSseParameters {
    return {
        mode: ConnectionMode.DIRECT,
        auth: {
            jwtKey,
        },
        platform: PlatformName.TWITCH,
        uniqueId,
    };
}

function open(config: SpiralSseParameters, options: SseTransportOptions = {}): SpiralSseClient {

    client = new SpiralSseClient(
        config,
        {
            hostname: gatewayHost,
            ...options,
        },
    );

    return client;

}

function recordingSource(sources: EventSource[]): typeof EventSource {
    return class RecordingEventSource extends EventSource {

        constructor(url: string | URL) {
            super(url);
            sources.push(this);
        }

    };
}

function recordTexts(connected: SpiralSseClient): string[] {

    const texts: string[] = [];
    connected.on(
        SpiralClientEvent.GLOBAL_MESSAGE_SENT,
        (frame) => texts.push(frame.payload.text),
    );

    return texts;

}

describe("SpiralSseClient in a browser", () => {
    it("opens a stream on another origin, with the JWT in the URL, and receives the room's frame", async () => {
        const connected = open(twitchRoom(GatewayRoom.CHAT));
        const texts = recordTexts(connected);

        await connected.connect();

        expect(connected.connected).toBe(true);
        expect(connected.transport.url.origin).toBe(`http://${gatewayHost}`);
        expect(connected.transport.url.origin).not.toBe(location.origin);
        expect(connected.transport.url.pathname).toBe(`/twitch/@${GatewayRoom.CHAT}`);
        expect(connected.transport.url.searchParams.get("auth.jwtKey")).toBe(GatewayKey.VALID);
        await expect.poll(() => texts).toEqual([CHAT_TEXT]);
    });

    it("emits a TikTok message under its own name", async () => {
        const connected = open(
            {
                mode: ConnectionMode.DIRECT,
                auth: {
                    jwtKey: GatewayKey.VALID,
                },
                platform: PlatformName.TIKTOK,
                uniqueId: GatewayRoom.NATIVE,
                options: {
                    normalizeUniqueId: true,
                    useEnterpriseApi: false,
                    webcastPlatform: WebcastPlatform.WEB,
                },
            },
        );
        const comments: string[] = [];
        connected.on(
            SpiralClientEvent.TIKTOK_CHAT_MESSAGE,
            (frame) => comments.push(frame.payload.content),
        );

        await connected.connect();

        await expect.poll(() => comments).toEqual([NATIVE_COMMENT]);
        expect(connected.transport.url.pathname).toBe(`/tiktok/@${GatewayRoom.NATIVE}`);
    });

    it("receives a 3 MiB frame and the one behind it", async () => {
        const connected = open(twitchRoom(GatewayRoom.LARGE));
        const texts = recordTexts(connected);

        await connected.connect();

        await expect.poll(() => texts.map((text) => text.length)).toEqual([LARGE_TEXT_LENGTH, CHAT_TEXT.length]);
    });

    it("refuses to send commands", async () => {
        const connected = open(twitchRoom(GatewayRoom.CHAT));

        await connected.connect();

        await expect(connected.subscriptions()).rejects.toMatchObject(
            {
                code: SpiralErrorCode.SPIRAL_ERROR_CODE_UNSUPPORTED,
            },
        );
    });

    it("closes from the client and leaves the EventSource closed", async () => {
        const sources: EventSource[] = [];
        const connected = open(
            twitchRoom(GatewayRoom.CHAT),
            {
                EventSource: recordingSource(sources),
            },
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
        expect(sources.map((source) => source.readyState)).toEqual([EventSource.CLOSED]);
    });

    it("learns the code and reason of a connection the gateway refuses", async () => {
        const connected = open(twitchRoom(
            GatewayRoom.CHAT,
            GatewayKey.REFUSED,
        ));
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

    it("learns the code and reason when the gateway closes the stream, and does not let the EventSource reconnect", async () => {
        const sources: EventSource[] = [];
        const connected = open(
            twitchRoom(GatewayRoom.ENDED),
            {
                EventSource: recordingSource(sources),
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
        expect(sources.map((source) => source.readyState)).toEqual([EventSource.CLOSED]);
    });

    it("cannot open a stream that is served without Access-Control-Allow-Origin", async () => {
        const connected = open(twitchRoom(
            GatewayRoom.CHAT,
            GatewayKey.SERVED_WITHOUT_CORS,
        ));

        await expect(connected.connect()).rejects.toMatchObject(
            {
                code: SpiralErrorCode.SPIRAL_ERROR_CODE_CONNECT_FAILED,
            },
        );
        expect(connected.connected).toBe(false);
    });
});
