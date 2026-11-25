import {BaseClient, type SpiralError, type WsTransportOptions} from "../../../common";
import type {DecodedData, LegacyCloseCode} from "../../schemas/events";
import type {LegacyClientOptions, LegacyDefaults, LegacySchemaVersion} from "../../schemas/options";
import {LegacyWsTransport, type LegacyClientFrame} from "../../transports/ws/transport";


export type TikTokSpiralClientOptions = WsTransportOptions;

export type LegacyEvents<V extends LegacySchemaVersion> = {
    open: () => void;
    close: (code: LegacyCloseCode, reason: string) => void;
    error: (error: SpiralError) => void;
    message: (event: DecodedData<V>) => void;
    /** One TikTok push frame, undecoded; only with the rawMessages feature */
    raw: (frame: Uint8Array) => void;
} & { [T in DecodedData<V>["type"]]: (data: Extract<DecodedData<V>, {type: T}>["data"]) => void };


/**
 * The ws.eulerstream.com client: one TikTok room over a WebSocket, events as the legacy gateway unwraps them.
 * No commands; the room is fixed by the URL. S is the schemaVersion feature, which types every Webcast event.
 */
export class TikTokSpiralClient<S extends LegacySchemaVersion = typeof LegacyDefaults.schemaVersion> extends BaseClient<LegacyClientFrame<S>, LegacyEvents<S>> {

    constructor(options: LegacyClientOptions<S>, clientOptions: TikTokSpiralClientOptions = {}) {
        super(new LegacyWsTransport(
            options,
            clientOptions,
        ));
    }

    protected dispatch(frame: LegacyClientFrame<S>): void {

        if (frame instanceof Uint8Array) {
            this.emitNamed(
                "raw",
                frame,
            );
            return;
        }

        for (const event of "messages" in frame ? frame.messages : [frame]) {
            this.emitNamed(
                "message",
                event,
            );
            this.emitNamed(
                event.type,
                event.data,
            );
        }

    }

}
