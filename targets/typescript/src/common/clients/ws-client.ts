import {Transport, type OmitEach, type SpiralConnectionInput} from "../schemas";
import {createConnectionUrl, readSpiralEvent} from "../utilities";
import {WsTransport, type WsTransportOptions} from "../transports/ws/transport";
import {SpiralClient} from "./spiral-client";


export type SpiralWsParameters = OmitEach<SpiralConnectionInput, "transport">;


export class SpiralWsClient extends SpiralClient {

    constructor(parameters: SpiralWsParameters, options: WsTransportOptions = {}) {
        super(new WsTransport(
            createConnectionUrl(
                {
                    ...parameters,
                    transport: Transport.WSS,
                },
                options.hostname,
            ),
            readSpiralEvent,
            options,
        ));
    }

}
