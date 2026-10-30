import {afterEach, describe, expect, expectTypeOf, it, vi} from "vitest";
import {
    ClientCloseCode,
    ConnectionMode,
    Platform,
    PlatformName,
    SpiralErrorCode,
    SubscribeCommandResponseCode,
    TikTokWebcastPlatform,
    type SpiralClient,
    type WsTransportOptions,
    SpiralClientEvent,
} from "../src/common";
import {SpiralSseClient, type SpiralSseParameters} from "../src/common";
import {SpiralWsClient, type SpiralWsParameters} from "../src/common";
import {buildEvent, commandReply, startMockGateway, type CommandHandler, type MockGateway} from "./support/mock-gateway";

const SUBSCRIBED = {
    code: SubscribeCommandResponseCode.SUBSCRIBE_RESPONSE_CODE_SUBSCRIBED,
};
const chatEvent = buildEvent(
    "GlobalMessageSentEvent",
    {
        text: "hello",
        user: {
            id: "1",
            username: "alice",
        },
    },
);
const replySubscribed: CommandHandler = (command, reply) => reply(commandReply(
    command,
    "SubscribeResult",
    SUBSCRIBED,
));

const multiplexed: SpiralWsParameters = {
    mode: ConnectionMode.MULTIPLEXED,
    auth: {
        apiKey: "k",
    },
};

const directOverSse: SpiralSseParameters = {
    mode: ConnectionMode.DIRECT,
    auth: {
        apiKey: "k",
    },
    platform: PlatformName.TWITCH,
    uniqueId: "xqc",
};

let gateway: MockGateway | undefined;
let client: {close(): void} | undefined;

afterEach(async () => {
    client?.close();
    client = undefined;
    await gateway?.stop();
    gateway = undefined;
    vi.unstubAllEnvs();
});

async function connect(options: Omit<WsTransportOptions, "hostname"> = {}, onCommand?: CommandHandler): Promise<SpiralClient> {
    gateway = await startMockGateway(onCommand);
    const connected = new SpiralWsClient(
        multiplexed,
        {
            hostname: new URL(gateway.url).host,
            ...options,
        },
    );
    client = connected;
    await connected.connect();
    return connected;
}

function recordFrames(target: SpiralClient) {
    const seen = {
        messages: [] as string[],
        types: [] as string[],
        natives: [] as string[],
        unknown: [] as string[],
    };
    target.on(
        SpiralClientEvent.GLOBAL_MESSAGE_SENT,
        (frame) => seen.messages.push(frame.payload.text),
    );
    target.on(
        SpiralClientEvent.TIKTOK_UNKNOWN,
        (frame) => seen.natives.push(frame.payload.method),
    );
    target.on(
        "frame",
        (frame) => seen.types.push(frame.type),
    );
    target.on(
        "unknown",
        (frame) => seen.unknown.push(frame.type),
    );
    return seen;
}

describe("SpiralClient", () => {
    it("connects with the parameters on the URL", async () => {
        const connected = await connect();
        expect(connected.connected).toBe(true);
        expect(gateway!.connectionUrls).toEqual(["/?transport=wss&auth.apiKey=k&mode=multiplexed"]);
    });

    it("subscribes and resolves with the gateway's result", async () => {
        const connected = await connect(
            {},
            replySubscribed,
        );

        const result = await connected.subscribe(
            Platform.PLATFORM_TWITCH,
            "xqc",
        );

        expect(result.code).toBe(SubscribeCommandResponseCode.SUBSCRIBE_RESPONSE_CODE_SUBSCRIBED);
        const sent = gateway!.received[0];
        expect(sent.type).toBe("SubscribeCommand");
        expect(sent.payload).toMatchObject(
            {
                platform: Platform.PLATFORM_TWITCH,
                channel: "xqc",
            },
        );
        expect(sent.payload.context?.correlationId).toBeTruthy();
    });

    it("dispatches an event by its name, and as unknown one it has no name for", async () => {
        const connected = await connect();
        const seen = recordFrames(connected);

        gateway!.push(chatEvent);
        gateway!.push(buildEvent(
            "TikTokUnknownEvent",
            {
                method: "TikTokFutureEvent",
                payload: "CJYB",
            },
        ));
        gateway!.push(buildEvent(
            "KickFutureEvent",
            {},
        ));

        await vi.waitFor(() => expect(seen.types).toHaveLength(3));
        expect(seen.messages).toEqual(["hello"]);
        expect(seen.natives).toEqual(["TikTokFutureEvent"]);
        expect(seen.unknown).toEqual(["KickFutureEvent"]);
    });

    it("names an event only if it can arrive as itself: one that comes inside a global event has no name to listen for", async () => {
        const names = Object.values(SpiralClientEvent);

        expect(names).not.toContain("KickChatMessageEvent");
        expect(names).not.toContain("TwitchRoomInfoEvent");
        // The whole chat cleared, and an unfollow, are nobody else's
        expect(names).toEqual(expect.arrayContaining(["TwitchClearChatEvent", "KickFollowersUpdatedEvent"]));

        const connected = await connect();
        const seen = recordFrames(connected);
        gateway!.push(buildEvent(
            "KickChatMessageEvent",
            {},
        ));

        await vi.waitFor(() => expect(seen.unknown).toEqual(["KickChatMessageEvent"]));
    });

    it("rejects in-flight commands with CLOSED carrying the gateway's close code", async () => {
        const connected = await connect(
            {},
            () => gateway?.closeAll(ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH),
        );
        const closed = new Promise<ClientCloseCode>((resolve) => connected.once(
            "close",
            (code) => resolve(code),
        ));

        await expect(connected.subscribe(
            Platform.PLATFORM_TWITCH,
            "xqc",
        )).rejects.toMatchObject(
            {
                name: "SpiralError",
                code: SpiralErrorCode.SPIRAL_ERROR_CODE_CLOSED,
                closeCode: ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH,
            },
        );
        expect(await closed).toBe(ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH);
        expect(connected.connected).toBe(false);
    });

    it("times out a command and still emits the late reply without an error", async () => {
        const connected = await connect({
            commandTimeoutMs: 50,
        }, (command, reply) =>
            setTimeout(
                () => reply(commandReply(
                    command,
                    "SubscribeResult",
                    SUBSCRIBED,
                )),
                100,
            ));
        const errors: unknown[] = [];
        connected.on(
            "error",
            (error) => errors.push(error),
        );
        const lateReply = new Promise((resolve) => connected.once(
            SpiralClientEvent.GLOBAL_COMMAND,
            resolve,
        ));

        await expect(connected.subscribe(
            Platform.PLATFORM_TWITCH,
            "xqc",
        )).rejects.toMatchObject(
            {
                code: SpiralErrorCode.SPIRAL_ERROR_CODE_TIMEOUT,
            },
        );
        await lateReply;
        expect(errors).toEqual([]);
    });

    it("rejects with DECODE at once when a JSON reply carries a result type outside the schema", async () => {
        const connected = await connect({
            commandTimeoutMs: 5_000,
        }, (command, reply) =>
            reply(JSON.stringify(
                {
                    context: {},
                    type: "GlobalCommandEvent",
                    payload: {
                        context: {
                            correlationId: command.payload.context?.correlationId,
                        },
                        type: "ErrorResult",
                        payload: {
                            reason: "nope",
                        },
                    },
                },
            )));
        const started = Date.now();

        await expect(connected.subscriptions()).rejects.toMatchObject(
            {
                code: SpiralErrorCode.SPIRAL_ERROR_CODE_DECODE,
            },
        );
        expect(Date.now() - started).toBeLessThan(1_000);
    });

    it("never times out a command when commandTimeoutMs is Infinity", async () => {
        const connected = await connect({
            commandTimeoutMs: Number.POSITIVE_INFINITY,
        }, (command, reply) =>
            setTimeout(
                () => reply(commandReply(
                    command,
                    "SubscribeResult",
                    SUBSCRIBED,
                )),
                50,
            ));

        await expect(connected.subscribe(
            Platform.PLATFORM_TWITCH,
            "xqc",
        )).resolves.toMatchObject(
            {
                code: SubscribeCommandResponseCode.SUBSCRIBE_RESPONSE_CODE_SUBSCRIBED,
            },
        );
    });

    it("reconnects straight after close()", async () => {
        const connected = await connect();

        connected.close();
        await connected.connect();

        expect(connected.connected).toBe(true);
        await vi.waitFor(() => expect(gateway?.connectionUrls).toHaveLength(2));
    });

    it("shares one connection attempt between concurrent connect() calls", async () => {
        gateway = await startMockGateway();
        const connected = new SpiralWsClient(
            multiplexed,
            {
                hostname: new URL(gateway.url).host,
            },
        );
        client = connected;

        await Promise.all([connected.connect(), connected.connect()]);

        expect(connected.connected).toBe(true);
        expect(gateway.connectionUrls).toHaveLength(1);
    });

    it("sends the options of the platform it names, under that platform", async () => {
        const connected = await connect(
            {},
            replySubscribed,
        );

        await connected.subscribe(
            Platform.PLATFORM_TIKTOK,
            "streamer",
            {
                useEnterpriseApi: true,
                webcastPlatform: TikTokWebcastPlatform.TIKTOK_WEBCAST_PLATFORM_MOBILE,
            },
        );

        expect(gateway!.received[0].payload).toMatchObject(
            {
                platform: "PLATFORM_TIKTOK",
                channel: "streamer",
                tiktok: {
                    useEnterpriseApi: true,
                    webcastPlatform: "TIKTOK_WEBCAST_PLATFORM_MOBILE",
                },
            },
        );
    });

    it("refuses to send before connect", async () => {
        const unconnected = new SpiralWsClient(
            multiplexed,
            {
                hostname: "127.0.0.1:1",
            },
        );
        await expect(unconnected.subscriptions()).rejects.toMatchObject(
            {
                code: SpiralErrorCode.SPIRAL_ERROR_CODE_NOT_CONNECTED,
            },
        );
    });

    it("rejects connect with CONNECT_FAILED when nothing is listening", async () => {
        const stopped = await startMockGateway();
        await stopped.stop();
        const unreachable = new SpiralWsClient(
            multiplexed,
            {
                hostname: new URL(stopped.url).host,
            },
        );
        client = unreachable;
        await expect(unreachable.connect()).rejects.toMatchObject(
            {
                code: SpiralErrorCode.SPIRAL_ERROR_CODE_CONNECT_FAILED,
            },
        );
    });

    it("receives over SSE and refuses to send commands on it", async () => {
        class FakeEventSource {
            public readyState = 0;
            public onopen: ((event: unknown) => void) | null = null;
            public onmessage: ((event: {data: unknown}) => void) | null = null;
            public onerror: ((event: unknown) => void) | null = null;
            constructor(public readonly url: string) {
                setTimeout(() => {
                    this.readyState = 1;
                    this.onopen?.({});
                    this.onmessage?.(
                        {
                            data: chatEvent,
                        },
                    );
                }, 0);
            }
            public addEventListener() {
                // This stream is never closed by the gateway
            }
            public close() {
                this.readyState = 2;
            }
        }
        const sse = new SpiralSseClient(
            directOverSse,
            {
                hostname: "localhost:1",
                EventSource: FakeEventSource,
            },
        );
        client = sse;
        const seen = recordFrames(sse);

        await sse.connect();

        expect(sse.transport.url.toString()).toBe("http://localhost:1/twitch/@xqc?transport=sse&auth.apiKey=k&mode=direct");
        await vi.waitFor(() => expect(seen.messages).toEqual(["hello"]));
        await expect(sse.subscriptions()).rejects.toMatchObject(
            {
                code: SpiralErrorCode.SPIRAL_ERROR_CODE_UNSUPPORTED,
            },
        );
    });

    it("reports a message it cannot read as a DECODE error, and stays connected", async () => {
        const connected = await connect();
        const codes: SpiralErrorCode[] = [];
        connected.on(
            "error",
            (error) => codes.push(error.code),
        );

        gateway!.push("not json");
        gateway!.push("null");
        gateway!.push('{"payload":{}}');

        await vi.waitFor(() => expect(codes).toEqual(Array(3).fill(SpiralErrorCode.SPIRAL_ERROR_CODE_DECODE)));
        expect(connected.connected).toBe(true);
    });

    it("types an event's payload by its name, its enums by theirs", async () => {
        const connected = await connect();

        connected.on(SpiralClientEvent.GLOBAL_ROOM_STATUS_CHANGED, (event) => {
            const type: SpiralClientEvent.GLOBAL_ROOM_STATUS_CHANGED = event.type;
            expect(type).toBeDefined();
            expectTypeOf(event.context.platformContext?.platform).toEqualTypeOf<Platform | undefined>();
            expectTypeOf(event.payload).not.toHaveProperty("source");
        });
        connected.on(SpiralClientEvent.GLOBAL_GIFT_SENT, ({ payload }) => {
            expectTypeOf(payload).toHaveProperty("twitch");
            expectTypeOf(payload).toHaveProperty("tiktok");
        });
        connected.on(
            "unknown",
            (event) => expectTypeOf(event.payload).toEqualTypeOf<unknown>(),
        );

        connected.on(
            // @ts-expect-error an event is named by its enum
            "GlobalMessageSentEvent",
            () => undefined,
        );
        connected.on(
            // @ts-expect-error a name that is no event of ours
            "GlobalNoSuchEvent",
            () => undefined,
        );
    });
});
