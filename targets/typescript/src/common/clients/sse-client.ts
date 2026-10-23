import {Transport, type DirectConnectionInput, type OmitEach} from "../schemas";
import {createConnectionUrl, readSpiralEvent} from "../utilities";
import {SseTransport, type SseTransportOptions} from "../transports/sse/transport";
import {SpiralClient} from "./spiral-client";


export type SpiralSseParameters = OmitEach<DirectConnectionInput, "transport">;


/**
 * One room over Server-Sent Events. It cannot send commands, so it is always a direct connection.
 */
export class SpiralSseClient extends SpiralClient {

    constructor(parameters: SpiralSseParameters, options: SseTransportOptions = {}) {
        super(new SseTransport(
            createConnectionUrl(
                {
                    ...parameters,
                    transport: Transport.SSE,
                },
                options.hostname,
            ),
            readSpiralEvent,
            options,
        ));
    }

}
