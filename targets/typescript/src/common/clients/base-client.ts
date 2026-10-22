import {EventEmitter} from "eventemitter3";
import type {ClientCloseCode} from "../schemas";
import type {BaseTransport} from "../transports/base/transport";


/**
 * What every client is beside the events it emits: a transport, whose open, close and errors it passes on
 */
export abstract class BaseClient<F, E extends EventEmitter.ValidEventTypes> extends EventEmitter<E> {

    protected constructor(public readonly transport: BaseTransport<F>) {

        super();

        for (const name of ["open", "close", "error"] as const) {
            transport.on(
                name,
                (...args: unknown[]) => this.emitNamed(
                    name,
                    ...args,
                ),
            );
        }

        transport.on(
            "frame",
            (frame) => this.dispatch(frame),
        );

    }

    public get connected(): boolean {
        return this.transport.connected;
    }

    public connect(): Promise<void> {
        return this.transport.connect();
    }

    public close(code?: ClientCloseCode, reason?: string): void {
        this.transport.close(
            code,
            reason,
        );
    }

    protected abstract dispatch(frame: F): void;

    // An event's name is known only when it arrives, which E cannot say
    protected emitNamed(name: string, ...args: unknown[]): void {
        (this.emit as (name: string, ...args: unknown[]) => boolean)(
            name,
            ...args,
        );
    }

}
