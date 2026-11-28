import {afterEach, describe, expect, it, vi} from "vitest";
import {
    ClientCloseCode,
    ConnectionMode,
    Platform,
    SpiralErrorCode,
    SubscribeCommandResponseCode,
    type JsonObject,
    type SpiralClient,
    type SpiralEvent,
    SpiralClientEvent,
} from "../../src/common";
import {buildCommandReply} from "../support/mock-gateway";
import {
    decodeEventFrame,
    encodeEventFrame,
    encodeEventPayload,
    SpiralGrpcClient,
    type SpiralGrpcParameters,
} from "../../src/server";
import {EventFrameContext, Platform as FramePlatform} from "../../src/server/transports/grpc/generated/v1/protocol/framing";
import {startMockGrpcGateway, type MockGrpcGateway, type MockGrpcGatewayOptions} from "./mock-grpc-gateway";

const SUBSCRIBED = {
    code: SubscribeCommandResponseCode.SUBSCRIBE_RESPONSE_CODE_SUBSCRIBED,
};
const CONTEXT: EventFrameContext = {
    channel: "xqc",
    platformContext: {
        platform: FramePlatform.PLATFORM_TWITCH,
    },
    serverContext: {
        serverRoomId: "r1",
        serverEventId: "e1",
        serverTsMs: "1700000000000",
        connectionId: "c1",
    },
};
const CHAT = {
    text: "hello",
    user: {
        id: "1",
        username: "alice",
    },
};

function buildFrame(type: string, payload: object): Uint8Array {
    return encodeEventFrame(
        type,
        CONTEXT,
        encodeEventPayload(payload as JsonObject),
    );
}

const frame = buildFrame(
    "GlobalMessageSentEvent",
    CHAT,
);

const multiplexed: SpiralGrpcParameters = {
    mode: ConnectionMode.MULTIPLEXED,
    auth: {
        apiKey: "k",
    },
};

let gateway: MockGrpcGateway | undefined;
let client: SpiralClient | undefined;

afterEach(async () => {
    client?.close();
    client = undefined;
    await gateway?.stop();
    gateway = undefined;
});

async function start(config: SpiralGrpcParameters, options?: MockGrpcGatewayOptions): Promise<SpiralGrpcClient> {
    gateway = await startMockGrpcGateway(options);
    const started = new SpiralGrpcClient(
        config,
        {
            hostname: gateway.address,
        },
    );
    client = started;
    return started;
}

describe("SpiralGrpcClient", () => {
    it("a multiplexed connection subscribes, gets its reply and receives frames", async () => {
        const connected = await start(multiplexed, {
            onCommand: (command, reply) => reply(buildFrame(
                "GlobalCommandEvent",
                buildCommandReply(
                    command,
                    "SubscribeResult",
                    SUBSCRIBED,
                ),
            )),
        });
        const messages: string[] = [];
        connected.on(
            SpiralClientEvent.GLOBAL_MESSAGE_SENT,
            (received) => messages.push(received.payload.text),
        );

        await connected.connect();
        const result = await connected.subscribe(
            Platform.PLATFORM_TWITCH,
            "xqc",
        );
        gateway!.push(frame);

        expect(result).toMatchObject(
            {
                code: SubscribeCommandResponseCode.SUBSCRIBE_RESPONSE_CODE_SUBSCRIBED,
            },
        );
        await vi.waitFor(() => expect(messages).toEqual(["hello"]));
    });

    it.each([
        [{
            apiKey: "k",
        }, "x-api-key", "k"],
        [{
            jwtKey: "j",
        }, "x-jwt-key", "j"],
    ])("sends %j as %s", async (auth, key, value) => {
        const connected = await start(
            {
                ...multiplexed,
                auth,
            },
        );

        await connected.connect();

        expect(gateway!.metadata[0].get(key)).toEqual([value]);
    });

    it("a refused connection fails connect() with the close code from the trailer", async () => {
        const refused = await start(
            multiplexed,
            {
                refuseWith: ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH,
            },
        );

        await expect(refused.connect()).rejects.toMatchObject(
            {
                code: SpiralErrorCode.SPIRAL_ERROR_CODE_CONNECT_FAILED,
                closeCode: ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH,
            },
        );
    });

    it("a server close reaches the close event with its Spiral code and reason", async () => {
        const connected = await start(multiplexed);
        const closed = vi.fn();
        connected.on(
            "close",
            closed,
        );

        await connected.connect();
        gateway!.closeAll(
            ClientCloseCode.CLIENT_CLOSE_CODE_MAX_LIFETIME_EXCEEDED,
            "max lifetime",
        );

        await vi.waitFor(() => expect(closed).toHaveBeenCalledTimes(1));
        expect(closed).toHaveBeenCalledWith(
            ClientCloseCode.CLIENT_CLOSE_CODE_MAX_LIFETIME_EXCEEDED,
            "max lifetime",
        );
    });

    it("connect() to an address nothing listens on rejects instead of hanging", async () => {
        const unreachable = new SpiralGrpcClient(
            multiplexed,
            {
                hostname: "127.0.0.1:1",
            },
        );
        client = unreachable;

        await expect(unreachable.connect()).rejects.toMatchObject(
            {
                code: SpiralErrorCode.SPIRAL_ERROR_CODE_CONNECT_FAILED,
            },
        );
    });

    it("close() emits close once, even when the status arrives afterwards", async () => {
        const connected = await start(multiplexed);
        const closed = vi.fn();
        connected.on(
            "close",
            closed,
        );

        await connected.connect();
        connected.close();
        await new Promise((resolve) => setTimeout(
            resolve,
            100,
        ));

        expect(closed).toHaveBeenCalledTimes(1);
        expect(closed).toHaveBeenCalledWith(
            ClientCloseCode.CLIENT_CLOSE_CODE_NORMAL,
            "",
        );
    });

    it("does not compile with a transport of the caller's", () => {
        const wrong: SpiralGrpcParameters = {
            ...multiplexed,
            // @ts-expect-error the client sets its own transport
            transport: "wss",
        };

        expect(new SpiralGrpcClient(wrong).transport.url.protocol).toBe("https:");
    });

    it("gives an event the same as its JSON, whatever the payload holds", async () => {
        const payload = {
            text: "héllo 👋",
            count: 0,
            ratio: 0.5,
            flag: false,
            nothing: null,
            kinds: [],
            empty: {},
            nested: [{
                a: [1, "2", [true]],
            }],
            id: "7412345678901234567",
        };
        const connected = await start(multiplexed);
        const events: SpiralEvent[] = [];
        connected.on(
            "frame",
            (event) => events.push(event),
        );

        await connected.connect();
        gateway!.push(buildFrame(
            "GlobalMessageSentEvent",
            payload,
        ));

        await vi.waitFor(() => expect(events).toHaveLength(1));
        expect(events[0]).toEqual(
            {
                type: "GlobalMessageSentEvent",
                context: EventFrameContext.toJSON(CONTEXT),
                payload,
            },
        );
        expect(events[0].context).toMatchObject(
            {
                platformContext: {
                    platform: Platform.PLATFORM_TWITCH,
                },
            },
        );
    });

    it("decodes a frame whose payload was encoded apart from it, once for many clients", () => {
        const shared = encodeEventPayload(CHAT);

        expect(["a", "b"].map((channel) => decodeEventFrame(encodeEventFrame(
            "GlobalMessageSentEvent",
            {
                ...CONTEXT,
                channel,
            },
            shared,
        )))).toMatchObject(["a", "b"].map((channel) => (
            {
                context: {
                    channel,
                },
                payload: CHAT,
            }
        )));
    });
});
