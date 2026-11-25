import {decodeError, parseJsonFrame, WsTransport, type WsTransportOptions} from "../../../common";
import type {LegacyFrame} from "../../schemas/events";
import {type LegacyClientOptions, type LegacySchemaVersion} from "../../schemas/options";
import {createLegacyUrl} from "./utilities";


/**
 * What the socket carries: JSON events, and TikTok's push frames as bytes when rawMessages is on
 */
export type LegacyClientFrame<V extends LegacySchemaVersion> = LegacyFrame<V> | Uint8Array;


/**
 * The WebSocket of the legacy contract: its URL, and what its messages are read as
 */
export class LegacyWsTransport<S extends LegacySchemaVersion> extends WsTransport<LegacyClientFrame<S>> {

    constructor(options: LegacyClientOptions<S>, clientOptions: WsTransportOptions = {}) {
        super(
            createLegacyUrl(
                options,
                clientOptions.hostname,
            ),
            (data) => {

                if (typeof data !== "string") {
                    if (options.features?.rawMessages) {
                        return data;
                    }

                    throw decodeError("Binary frame without the rawMessages feature");
                }

                const frame = parseJsonFrame(data);

                if (!Array.isArray(frame.messages) && typeof frame.type !== "string") {
                    throw decodeError("Frame is neither an event nor a bundle");
                }

                return frame as unknown as LegacyFrame<S>;

            },
            clientOptions,
        );
    }

}
