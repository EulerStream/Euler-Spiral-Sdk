import type {AddressInfo} from "node:net";
import {vi} from "vitest";
import {WebSocket, WebSocketServer} from "ws";
import type {CommandName, OutgoingCommand, ResultOf} from "../../src/common";


export type Outbound = Uint8Array | string;
export type ReceivedCommand = OutgoingCommand & {payload: {context?: {correlationId: string}}};
export type CommandHandler = (command: ReceivedCommand, reply: (data: Outbound) => void, socket: WebSocket) => void;

export interface MockGateway {
    url: string;
    connectionUrls: string[];
    received: ReceivedCommand[];
    push(data: Outbound): void;
    closeAll(code?: number): void;
    stop(): Promise<void>;
}

export const gatewayContext = {
    channel: "xqc",
    serverContext: {
        serverRoomId: "r1",
        serverEventId: "e1",
        serverTsMs: "1700000000000",
        connectionId: "c1",
    },
};


export function buildEvent(type: string, payload: object): string {
    return JSON.stringify(
        {
            type,
            context: gatewayContext,
            payload,
        },
    );
}

/** What GlobalCommandEvent says for a command, before a transport writes it */
export function buildCommandReply<K extends CommandName>(command: ReceivedCommand, type: string, result: Partial<ResultOf<K>>): object {
    return {
        context: command.payload.context,
        type,
        payload: result,
    };
}

export function commandReply<K extends CommandName>(command: ReceivedCommand, type: string, result: Partial<ResultOf<K>>): string {
    return buildEvent(
        "GlobalCommandEvent",
        buildCommandReply<K>(
            command,
            type,
            result,
        ),
    );
}

export async function startMockGateway(onCommand?: CommandHandler): Promise<MockGateway> {

    const server = new WebSocketServer(
        {
            host: "127.0.0.1",
            port: 0,
        },
    );
    await new Promise<void>((resolve) => server.once(
        "listening",
        () => resolve(),
    ));

    const url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
    vi.stubEnv(
        "EULER_SPIRAL_URL",
        url,
    );
    const connectionUrls: string[] = [];
    const received: ReceivedCommand[] = [];

    server.on("connection", (socket, request) => {
        connectionUrls.push(request.url ?? "");
        socket.on("message", (data) => {
            const command = JSON.parse(data.toString()) as ReceivedCommand;
            received.push(command);
            onCommand?.(
                command,
                (out) => socket.send(out),
                socket,
            );
        });
    });

    return {
        url,
        connectionUrls,
        received,
        push: (data) => server.clients.forEach((client) => client.send(data)),
        closeAll: (code = 1000) => server.clients.forEach((client) => client.close(code)),
        stop: () =>
            new Promise<void>((resolve) => {
                server.clients.forEach((client) => client.terminate());
                server.close(() => resolve());
            }),
    };

}
