import {afterEach, describe, expect, it, vi} from "vitest";
import {
    ClientCloseCode,
    ConnectionMode,
    PlatformName,
    SSE_CLOSE_EVENT,
    type WsTransportOptions,
} from "../src/common";
import {SpiralSseClient, type SpiralSseParameters} from "../src/common";
import {SpiralWsClient, type SpiralWsParameters} from "../src/common";
import {startMockGateway, type MockGateway} from "./support/mock-gateway";

interface SourceEvent {
    data: unknown;
}

type SourceListener = (event: SourceEvent) => void;

interface Closed {
    code: ClientCloseCode;
    reason: string;
}

const multiplexed: SpiralWsParameters = {
    mode: ConnectionMode.MULTIPLEXED,
    auth: {
        jwtKey: "j",
    },
};
const directOverSse: SpiralSseParameters = {
    mode: ConnectionMode.DIRECT,
    auth: {
        jwtKey: "j",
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
    vi.unstubAllGlobals();
});

async function connect(options: Omit<WsTransportOptions, "hostname"> = {}): Promise<SpiralWsClient> {

    gateway = await startMockGateway();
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

function nextClose(target: SpiralWsClient | SpiralSseClient): Promise<Closed> {
    return new Promise((resolve) => target.once(
        "close",
        (code, reason) => resolve(
            {
                code,
                reason,
            },
        ),
    ));
}

// An EventSource as a browser's behaves: named events reach addEventListener only, and nothing is dispatched once it is closed
class ScriptedEventSource {

    public static last: ScriptedEventSource | undefined;
    public readyState = 0;
    public onopen: ((event: unknown) => void) | null = null;
    public onmessage: SourceListener | null = null;
    public onerror: ((event: unknown) => void) | null = null;
    private readonly listeners = new Map<string, SourceListener[]>();

    constructor(public readonly url: string) {
        ScriptedEventSource.last = this;
    }

    public addEventListener(type: string, listener: SourceListener): void {
        this.listeners.set(
            type,
            [...(this.listeners.get(type) ?? []), listener],
        );
    }

    public close(): void {
        this.readyState = 2;
    }

    public open(): void {
        this.readyState = 1;
        this.onopen?.({});
    }

    public dispatch(type: string, data: string): void {

        if (this.readyState === 2) {
            return;
        }

        for (const listener of this.listeners.get(type) ?? []) {
            listener(
                {
                    data,
                },
            );
        }

    }

    // The stream ended: a browser reports an error and goes back to connecting, unless it was closed
    public end(): void {

        if (this.readyState === 2) {
            return;
        }

        this.readyState = 0;
        this.onerror?.({});

    }

}

describe("WsTransport", () => {
    it.each([
        ["a code below 3000 other than 1000", ClientCloseCode.CLIENT_CLOSE_CODE_SERVICE_RESTART, "restarting"],
        ["the unspecified code", ClientCloseCode.CLIENT_CLOSE_CODE_UNSPECIFIED, ""],
        ["a reason over 123 bytes", ClientCloseCode.CLIENT_CLOSE_CODE_NORMAL, "r".repeat(124)],
    ])("closes the socket all the same when the WebSocket refuses to send %s", async (_name, code, reason) => {
        const sockets: WebSocket[] = [];
        class RecordingWebSocket extends WebSocket {

            constructor(url: string) {
                super(url);
                sockets.push(this);
            }

        }
        const connected = await connect(
            {
                WebSocket: RecordingWebSocket,
            },
        );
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
        await vi.waitFor(() => expect(sockets.map((socket) => socket.readyState)).toEqual([WebSocket.CLOSED]));
    });
});

describe("SseTransport", () => {
    function open(): SpiralSseClient {

        const sse = new SpiralSseClient(
            directOverSse,
            {
                hostname: "localhost:1",
                EventSource: ScriptedEventSource,
            },
        );
        client = sse;

        return sse;

    }

    it("closes with the code and reason of the gateway's close event, and closes the EventSource before it reconnects", async () => {
        const sse = open();
        const closes: Closed[] = [];
        sse.on(
            "close",
            (code, reason) => closes.push(
                {
                    code,
                    reason,
                },
            ),
        );
        const connecting = sse.connect();
        const source = ScriptedEventSource.last!;

        source.open();
        await connecting;
        source.dispatch(
            SSE_CLOSE_EVENT,
            JSON.stringify(
                {
                    code: ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH,
                    reason: "invalid credential",
                },
            ),
        );
        source.end();

        expect(closes).toEqual([{
            code: ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH,
            reason: "invalid credential",
        }]);
        expect(sse.connected).toBe(false);
        expect(source.readyState).toBe(2);
    });

    it("closes with no code when the stream ends without a close event", async () => {
        const sse = open();
        const closed = nextClose(sse);
        const connecting = sse.connect();
        const source = ScriptedEventSource.last!;

        source.open();
        await connecting;
        source.end();

        expect(await closed).toEqual(
            {
                code: ClientCloseCode.CLIENT_CLOSE_CODE_UNSPECIFIED,
                reason: "",
            },
        );
        expect(source.readyState).toBe(2);
    });
});
