import {EventEmitter} from "eventemitter3";
import {ClientCloseCode, SpiralErrorCode, SpiralClientEvent, type CommandInput, type CommandName, type GlobalCommandEvent, type JsonObject, type ResultOf} from "../../schemas";
import {decodeError, SpiralError} from "../../errors";


/** Reads one message of a connection into what its client is handed */
export type FrameReader<F> = (data: string | Uint8Array) => F;

/** A command as it is sent: its name, and its JSON */
export interface OutgoingCommand {
    type: CommandName;
    payload: JsonObject;
}

export interface TransportEvents<F> {
    open: () => void;
    close: (code: ClientCloseCode, reason: string) => void;
    error: (error: SpiralError) => void;
    frame: (frame: F) => void;
}

export interface TransportOptions {
    /** The gateway's host */
    hostname?: string;
    /** How long a command waits for its reply. Infinity waits until the connection closes */
    commandTimeoutMs?: number;
}

interface PendingCommand {
    type: CommandName;
    resolve: (result: unknown) => void;
    reject: (error: SpiralError) => void;
    timer: ReturnType<typeof setTimeout> | undefined;
}

interface ConnectAttempt {
    promise: Promise<void>;
    resolve: () => void;
    reject: (error: SpiralError) => void;
}


const DEFAULT_COMMAND_TIMEOUT_MS = 10_000;
// A longer timer fires at once
const MAX_TIMER_MS = 2_147_483_647;


/**
 * Connection lifecycle and command/reply correlation shared by every transport.
 * Subclasses own the native connection and report back through handleOpen/handleData/handleClose/handleError.
 */
export abstract class BaseTransport<F> extends EventEmitter<TransportEvents<F>> {

    private readonly commandTimeoutMs: number;
    private readonly pending = new Map<string, PendingCommand>();
    private attempt: ConnectAttempt | undefined;
    private open = false;
    private commandsSent = 0;

    protected constructor(public readonly url: URL, private readonly read: FrameReader<F>, options: TransportOptions) {
        super();
        this.commandTimeoutMs = options.commandTimeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS;
    }

    public get connected(): boolean {
        return this.open;
    }

    /**
     * Open the native connection and route its events to the handle* methods
     */
    protected abstract openConnection(): void;

    /**
     * Tear the native connection down silently; must be idempotent and must not call the handle* methods afterwards
     */
    protected abstract closeConnection(code: ClientCloseCode, reason: string): void;

    /** Throws a SpiralError when the connection cannot carry one */
    protected abstract writeCommand(command: OutgoingCommand): void;

    /**
     * Resolve once the connection is open. Concurrent calls share one attempt.
     */
    public connect(): Promise<void> {

        if (this.open) {
            return Promise.resolve();
        }

        if (this.attempt) {
            return this.attempt.promise;
        }

        let resolve!: () => void;
        let reject!: (error: SpiralError) => void;
        const promise = new Promise<void>((res, rej) => {
            resolve = res;
            reject = rej;
        });
        this.attempt = {
            promise,
            resolve,
            reject,
        };

        try {
            this.openConnection();
        } catch (error) {
            this.handleError(error);
        }

        return promise;

    }

    /**
     * Close the connection, rejecting in-flight commands with CLOSED and a pending connect with CONNECT_FAILED
     */
    public close(code: ClientCloseCode = ClientCloseCode.CLIENT_CLOSE_CODE_NORMAL, reason: string = ""): void {
        if (this.open || this.attempt) {
            this.handleClose(
                code,
                reason,
            );
        }
    }

    /**
     * Send a command and resolve with its result, matched by correlation id
     *
     * @param type The command's name
     * @param command The command's fields, minus the context the transport fills in
     */
    public sendCommand<K extends CommandName>(type: K, command: CommandInput<K>): Promise<ResultOf<K>> {

        if (!this.open) {
            return Promise.reject(new SpiralError(
                SpiralErrorCode.SPIRAL_ERROR_CODE_NOT_CONNECTED,
                "Call connect() before sending commands",
            ));
        }

        this.commandsSent += 1;
        const correlationId = String(this.commandsSent);

        return new Promise<ResultOf<K>>((resolve, reject) => {

            this.writeCommand(
                {
                    type,
                    payload: {
                        ...command,
                        context: {
                            correlationId,
                        },
                    },
                },
            );

            const timer = Number.isFinite(this.commandTimeoutMs) ? setTimeout(
                () => {
                    this.pending.delete(correlationId);
                    reject(new SpiralError(
                        SpiralErrorCode.SPIRAL_ERROR_CODE_TIMEOUT,
                        `${type} got no reply within ${this.commandTimeoutMs} ms`,
                    ));
                },
                Math.min(
                    this.commandTimeoutMs,
                    MAX_TIMER_MS,
                ),
            ) : undefined;

            this.pending.set(
                correlationId,
                {
                    type,
                    resolve: resolve as (result: unknown) => void,
                    reject,
                    timer,
                },
            );

        });

    }

    protected handleOpen(): void {
        const attempt = this.attempt;
        this.attempt = undefined;
        this.open = true;
        attempt?.resolve();
        this.emit("open");
    }

    protected handleData(data: string | Uint8Array): void {

        let frame: F;

        try {
            frame = this.read(data);
        } catch (error) {
            this.emit(
                "error",
                error instanceof SpiralError ? error : decodeError(
                    "Unreadable frame",
                    error,
                ),
            );
            return;
        }

        const { type, payload } = frame as {type?: unknown; payload?: unknown};

        if (type === SpiralClientEvent.GLOBAL_COMMAND) {
            this.settle(payload as GlobalCommandEvent);
        }

        this.emit(
            "frame",
            frame,
        );

    }

    protected handleClose(code: ClientCloseCode, reason: string): void {

        const wasOpen = this.open;
        const attempt = this.attempt;
        const pending = [...this.pending.values()];
        this.closeConnection(
            code,
            reason,
        );
        this.open = false;
        this.attempt = undefined;
        this.pending.clear();

        for (const command of pending) {
            clearTimeout(command.timer);
            command.reject(new SpiralError(
                SpiralErrorCode.SPIRAL_ERROR_CODE_CLOSED,
                `Connection closed with code ${code}`,
                {
                    closeCode: code,
                },
            ));
        }

        attempt?.reject(new SpiralError(
            SpiralErrorCode.SPIRAL_ERROR_CODE_CONNECT_FAILED,
            "Connection closed before it opened",
            {
                closeCode: code,
            },
        ));

        if (wasOpen) {
            this.emit(
                "close",
                code,
                reason,
            );
        }

    }

    /**
     * A failure before the connection opens fails the connect; one after it is reported by the close that follows
     */
    protected handleError(error?: unknown): void {

        const attempt = this.attempt;

        if (!attempt) {
            return;
        }

        this.attempt = undefined;
        this.closeConnection(
            ClientCloseCode.CLIENT_CLOSE_CODE_NORMAL,
            "",
        );
        attempt.reject(new SpiralError(
            SpiralErrorCode.SPIRAL_ERROR_CODE_CONNECT_FAILED,
            "Could not connect to the Spiral gateway",
            {
                cause: error,
            },
        ));

    }

    private settle(event: GlobalCommandEvent): void {

        const correlationId = event.context?.correlationId ?? "";
        const pending = this.pending.get(correlationId);

        if (!pending) {
            return;
        }

        this.pending.delete(correlationId);
        clearTimeout(pending.timer);

        const expected = pending.type.replace(
            /Command$/,
            "Result",
        );

        if (event.type === expected) {
            pending.resolve(event.payload);
        } else {
            pending.reject(decodeError(`Expected ${expected}, got ${event.type}`));
        }

    }

}
