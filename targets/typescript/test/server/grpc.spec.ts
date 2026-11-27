import {afterEach, describe, expect, it, vi} from "vitest";
import {
    ClientCloseCode,
    ConnectionMode,
    Platform,
    SpiralErrorCode,
    SubscribeCommandResponseCode,
    type JsonObject,
    type SpiralClient,
    SpiralClientEvent,
} from "../../src/common";
import {buildCommandReply} from "../support/mock-gateway";
import {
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
});
