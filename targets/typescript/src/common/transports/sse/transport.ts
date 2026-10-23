import {ClientCloseCode, SpiralErrorCode} from "../../schemas";
import {invalidOptions, SpiralError} from "../../errors";
import {BaseTransport, type FrameReader, type TransportOptions} from "../base/transport";


// SSE has no close frame and EventSource shows neither a status nor a body on error, so the gateway
// ends a stream with one event of this type whose data is an SseClose
export const SSE_CLOSE_EVENT = "close";

export interface SseClose {
    code: number;
    reason: string;
}

export type EventSourceConstructor = new (url: string) => unknown;

export interface SseTransportOptions extends TransportOptions {
    /** For a runtime without a global EventSource, e.g. the one of the eventsource package */
    EventSource?: EventSourceConstructor;
}

interface SourceEvent {
    data: string;
}

interface SourceLike {
    close(): void;
    addEventListener(type: string, listener: (event: SourceEvent) => void): void;
    onopen: (() => void) | null;
    onmessage: ((event: SourceEvent) => void) | null;
    onerror: ((event: unknown) => void) | null;
}


const noop = () => undefined;


/**
 * Receive-only transport over Server-Sent Events
 */
export class SseTransport<F> extends BaseTransport<F> {

    private readonly EventSourceImpl: EventSourceConstructor;
    private source: SourceLike | undefined;

    constructor(url: URL, read: FrameReader<F>, options: SseTransportOptions = {}) {

        super(
            url,
            read,
            options,
        );
        const EventSourceImpl = options.EventSource ?? (globalThis as {EventSource?: EventSourceConstructor}).EventSource;

        if (!EventSourceImpl) {
            throw invalidOptions("No global EventSource; pass the EventSource option, e.g. from the eventsource package");
        }

        this.EventSourceImpl = EventSourceImpl;

    }

    protected openConnection(): void {

        const source = new this.EventSourceImpl(this.url.toString()) as SourceLike;
        source.onopen = () => this.handleOpen();
        source.onmessage = (event) => this.handleData(event.data);
        // The gateway says why it closes, a refusal included, in a last event. Closing on it also stops the
        // EventSource before it reconnects to the stream that ended.
        source.addEventListener(
            SSE_CLOSE_EVENT,
            (event) => {
                if (this.source === source) {
                    const { code, reason } = JSON.parse(event.data) as SseClose;
                    this.handleClose(
                        code,
                        reason,
                    );
                }
            },
        );
        // EventSource reconnects on its own and the SDK does not, so any error ends this connection
        source.onerror = (event) => {
            if (this.connected) {
                this.handleClose(
                    ClientCloseCode.CLIENT_CLOSE_CODE_UNSPECIFIED,
                    "",
                );
            } else {
                this.handleError(event);
            }
        };
        this.source = source;

    }

    protected closeConnection(): void {

        const source = this.source;

        if (!source) {
            return;
        }

        this.source = undefined;
        source.onopen = source.onmessage = source.onerror = noop;
        source.close();

    }

    protected writeCommand(): void {
        throw new SpiralError(
            SpiralErrorCode.SPIRAL_ERROR_CODE_UNSUPPORTED,
            "The SSE transport cannot send commands",
        );
    }

}
