import {createServer, type IncomingMessage, type ServerResponse} from "node:http";
import type {AddressInfo} from "node:net";
import {WebSocketServer, type WebSocket} from "ws";
import {
    ClientCloseCode,
    ConnectionMode,
    SSE_CLOSE_EVENT,
    SubscribeCommandResponseCode,
    SubscriptionsCommandResponseCode,
    TikTokClientCloseCode,
    UnsubscribeCommandResponseCode,
    type CommandName,
    type ResultOf,
    type SubscribeCommand,
    type Subscription,
} from "../../../src/common";
import type {ReceivedCommand} from "../../support/mock-gateway";
import {
    CHAT_TEXT,
    CLOSES_PATH,
    GatewayKey,
    GatewayRoom,
    LARGE_TEXT_LENGTH,
    LEGACY_AGENT_ID,
    LEGACY_GIFT_ID,
    NATIVE_COMMENT,
    RAW_PUSH_FRAME,
    REFUSAL_REASON,
    ROOM_END_REASON,
    type ObservedClose,
} from "../mock-gateway-contract";


export interface BrowserGateway {
    host: string;
    stop(): Promise<void>;
}

type WriteFrame = (frame: string) => void;
type CloseConnection = (code: number, reason: string) => void;

const ALLOW_ORIGIN_HEADER = "Access-Control-Allow-Origin";
const ANY_ORIGIN = "*";


// A direct connection's room is its path, /{platform}/@{uniqueId}
function readRoom(url: URL): string {
    return decodeURIComponent(url.pathname.split("/@")[1] ?? "");
}

function renderFrame(type: string, room: string, payload: object): string {
    return JSON.stringify(
        {
            type,
            context: {
                channel: room,
            },
            payload,
        },
    );
}

function chatFrame(room: string, text: string): string {
    return renderFrame(
        "GlobalMessageSentEvent",
        room,
        {
            text,
        },
    );
}

function roomFrames(room: string): string[] {

    switch (room) {
        case GatewayRoom.NATIVE:
            return [
                renderFrame(
                    "TikTokChatMessageEvent",
                    room,
                    {
                        content: NATIVE_COMMENT,
                    },
                ),
            ];
        case GatewayRoom.LARGE:
            return [
                chatFrame(
                    room,
                    "x".repeat(LARGE_TEXT_LENGTH),
                ),
                chatFrame(
                    room,
                    CHAT_TEXT,
                ),
            ];
        default:
            return [
                chatFrame(
                    room,
                    CHAT_TEXT,
                ),
            ];
    }

}

// A direct connection's one room: its frames, then the close of a room that has ended
function serveRoom(room: string, write: WriteFrame, close: CloseConnection): void {

    for (const frame of roomFrames(room)) {
        write(frame);
    }

    if (room === GatewayRoom.ENDED) {
        close(
            TikTokClientCloseCode.TIKTOK_CLIENT_CLOSE_CODE_STREAM_END,
            ROOM_END_REASON,
        );
    }

}

function commandReply<K extends CommandName>(command: ReceivedCommand, type: string, result: Partial<ResultOf<K>>): string {
    return renderFrame(
        "GlobalCommandEvent",
        "",
        {
            context: command.payload.context,
            type,
            payload: result,
        },
    );
}

// A multiplexed connection: each command is answered, and a subscribed room sends its frames
function serveCommands(socket: WebSocket, write: WriteFrame): void {

    let subscriptions: Subscription[] = [];

    socket.on("message", (data) => {

        const command = JSON.parse(data.toString()) as ReceivedCommand;
        const { platform, channel } = command.payload as unknown as SubscribeCommand;

        switch (command.type) {
            case "SubscribeCommand":
                subscriptions.push(
                    {
                        platform,
                        channel,
                        shardId: "",
                    },
                );
                write(commandReply<"SubscribeCommand">(
                    command,
                    "SubscribeResult",
                    {
                        code: SubscribeCommandResponseCode.SUBSCRIBE_RESPONSE_CODE_SUBSCRIBED,
                    },
                ));
                roomFrames(channel).forEach(write);
                break;
            case "UnsubscribeCommand":
                subscriptions = subscriptions.filter((subscription) => subscription.channel !== channel);
                write(commandReply<"UnsubscribeCommand">(
                    command,
                    "UnsubscribeResult",
                    {
                        code: UnsubscribeCommandResponseCode.UNSUBSCRIBE_RESPONSE_CODE_UNSUBSCRIBED,
                    },
                ));
                break;
            case "SubscriptionsCommand":
                write(commandReply<"SubscriptionsCommand">(
                    command,
                    "SubscriptionsResult",
                    {
                        code: SubscriptionsCommandResponseCode.SUBSCRIPTIONS_RESPONSE_CODE_LISTED,
                        subscriptions,
                    },
                ));
                break;
        }

    });

}

// The ws.eulerstream.com contract: one event, one bundle, and TikTok's push frame as bytes with rawMessages
function serveLegacy(socket: WebSocket, url: URL): void {

    socket.send(JSON.stringify(
        {
            type: "WebcastChatMessage",
            data: {
                comment: NATIVE_COMMENT,
            },
        },
    ));
    socket.send(JSON.stringify(
        {
            timestamp: Date.now(),
            messages: [
                {
                    type: "tiktok.connect",
                    data: {
                        agentId: LEGACY_AGENT_ID,
                    },
                },
                {
                    type: "WebcastGiftMessage",
                    data: {
                        giftId: LEGACY_GIFT_ID,
                    },
                },
            ],
        },
    ));

    if (url.searchParams.get("features.rawMessages") === "true") {
        socket.send(new Uint8Array(RAW_PUSH_FRAME));
    }

    if (url.searchParams.get("uniqueId") === GatewayRoom.ENDED) {
        socket.close(
            TikTokClientCloseCode.TIKTOK_CLIENT_CLOSE_CODE_STREAM_END,
            ROOM_END_REASON,
        );
    }

}


/**
 * The gateway the browser specs connect to: WebSocket (multiplexed, direct and legacy) and SSE on one
 * listener, refusing and closing the way the Spiral gateway does. It listens on 127.0.0.1, which is
 * another origin than the page under test.
 */
export async function startBrowserGateway(): Promise<BrowserGateway> {

    const closes = new Map<string, ObservedClose[]>();

    function admitSocket(socket: WebSocket, key: string): boolean {

        socket.on("close", (code, reason) => {
            closes.set(
                key,
                [
                    ...(closes.get(key) ?? []),
                    {
                        code,
                        reason: reason.toString("utf8"),
                    },
                ],
            );
        });

        if (key === GatewayKey.REFUSED) {
            socket.close(
                ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH,
                REFUSAL_REASON,
            );
        }

        return key !== GatewayKey.REFUSED;

    }

    function onSocket(socket: WebSocket, request: IncomingMessage): void {

        const url = new URL(
            request.url ?? "/",
            `ws://${request.headers.host}`,
        );

        const mode = url.searchParams.get("mode");

        if (!admitSocket(
            socket,
            url.searchParams.get(mode === null ? "jwtKey" : "auth.jwtKey") ?? "",
        )) {
            return;
        }

        const write: WriteFrame = (frame) => socket.send(frame);

        switch (mode) {
            case null:
                serveLegacy(
                    socket,
                    url,
                );
                break;
            case ConnectionMode.DIRECT:
                serveRoom(
                    readRoom(url),
                    write,
                    (code, reason) => socket.close(
                        code,
                        reason,
                    ),
                );
                break;
            default:
                serveCommands(
                    socket,
                    write,
                );
        }

    }

    // The stream as the gateway writes it: a 200 whatever happens, numbered events, and a refusal or a
    // close as a last event of its own type
    function onStream(url: URL, response: ServerResponse): void {

        const key = url.searchParams.get("auth.jwtKey") ?? url.searchParams.get("auth.apiKey") ?? "";
        let lastEventId = 0;

        // The gateway writes a keep-alive comment on a timer; one before every event here shows a browser's
        // reader takes it for nothing
        const writeEvent = (data: string, type?: string): void => {
            lastEventId += 1;
            response.write(": keep-alive\n\n");
            response.write(`${type === undefined ? "" : `event: ${type}\n`}id: ${lastEventId}\ndata: ${data}\n\n`);
        };
        const close: CloseConnection = (code, reason) => {
            writeEvent(
                JSON.stringify(
                    {
                        code,
                        reason,
                    },
                ),
                SSE_CLOSE_EVENT,
            );
            response.end();
        };

        response.writeHead(
            200,
            {
                "Content-Type": "text/event-stream",
                "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0, no-transform",
                ...(key === GatewayKey.SERVED_WITHOUT_CORS ? {} : {
                    [ALLOW_ORIGIN_HEADER]: ANY_ORIGIN,
                }),
            },
        );
        response.write("\n");

        if (key === GatewayKey.REFUSED) {
            close(
                ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH,
                REFUSAL_REASON,
            );
            return;
        }

        serveRoom(
            readRoom(url),
            (frame) => writeEvent(frame),
            close,
        );

    }

    const server = createServer((request, response) => {

        const url = new URL(
            request.url ?? "/",
            `http://${request.headers.host}`,
        );

        if (url.pathname === CLOSES_PATH) {
            response.writeHead(
                200,
                {
                    "Content-Type": "application/json",
                    [ALLOW_ORIGIN_HEADER]: ANY_ORIGIN,
                },
            );
            response.end(JSON.stringify(closes.get(url.searchParams.get("key") ?? "") ?? []));
            return;
        }

        onStream(
            url,
            response,
        );

    });
    const sockets = new WebSocketServer(
        {
            server,
        },
    );
    sockets.on(
        "connection",
        onSocket,
    );

    await new Promise<void>((resolve) => server.listen(
        0,
        "127.0.0.1",
        resolve,
    ));

    return {
        host: `127.0.0.1:${(server.address() as AddressInfo).port}`,
        stop: () =>
            new Promise<void>((resolve) => {
                sockets.clients.forEach((client) => client.terminate());
                server.closeAllConnections();
                server.close(() => resolve());
            }),
    };

}
