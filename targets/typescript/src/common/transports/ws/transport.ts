import {SpiralErrorCode, type ClientCloseCode} from "../../schemas";
import {invalidOptions, SpiralError} from "../../errors";
import {BaseTransport, type FrameReader, type OutgoingCommand, type TransportOptions} from "../base/transport";


export type WebSocketConstructor = new (url: string) => unknown;

export interface WsTransportOptions extends TransportOptions {
    /** For a runtime without a global WebSocket, e.g. the one of the ws package */
    WebSocket?: WebSocketConstructor;
}

interface SocketLike {
    binaryType: string;
    readyState: number;
    send(data: string): void;
    close(code?: number, reason?: string): void;
    onopen: (() => void) | null;
    onmessage: ((event: {data: string | ArrayBuffer}) => void) | null;
    onclose: ((event: {code: number; reason: string}) => void) | null;
    onerror: ((event: unknown) => void) | null;
}


const OPEN = 1;
const noop = () => undefined;


/**
 * Bidirectional transport over a WebSocket, browser-native or injected
 */
export class WsTransport<F> extends BaseTransport<F> {

    private readonly WebSocketImpl: WebSocketConstructor;
    private socket: SocketLike | undefined;

    constructor(url: URL, read: FrameReader<F>, options: WsTransportOptions = {}) {

        super(
            url,
            read,
            options,
        );
        const WebSocketImpl = options.WebSocket ?? (globalThis as {WebSocket?: WebSocketConstructor}).WebSocket;

        if (!WebSocketImpl) {
            throw invalidOptions("No global WebSocket; pass the WebSocket option, e.g. from the ws package");
        }

        this.WebSocketImpl = WebSocketImpl;

    }

    protected openConnection(): void {

        const socket = new this.WebSocketImpl(this.url.toString()) as SocketLike;
        socket.binaryType = "arraybuffer";
        socket.onopen = () => this.handleOpen();
        socket.onmessage = ({ data }) => this.handleData(typeof data === "string" ? data : new Uint8Array(data));
        socket.onerror = (event) => this.handleError(event);
        socket.onclose = ({ code, reason }) => this.handleClose(
            code,
            reason,
        );
        this.socket = socket;

    }

    protected closeConnection(code: ClientCloseCode, reason: string): void {

        const socket = this.socket;

        if (!socket) {
            return;
        }

        this.socket = undefined;
        // ws turns an unhandled "error" into a throw, so the handlers are replaced rather than removed
        socket.onopen = socket.onmessage = socket.onerror = socket.onclose = noop;

        // The WebSocket API takes only 1000 or 3000-4999 as a code and at most 123 bytes of reason, and throws
        // on anything else. The socket has to close all the same, so it then closes without either.
        try {
            socket.close(
                code,
                reason,
            );
        } catch {
            socket.close();
        }

    }

    protected writeCommand(command: OutgoingCommand): void {

        if (this.socket?.readyState !== OPEN) {
            throw new SpiralError(
                SpiralErrorCode.SPIRAL_ERROR_CODE_NOT_CONNECTED,
                "Socket is not open",
            );
        }

        this.socket.send(JSON.stringify(command));

    }

}
