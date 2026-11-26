import {
    parseConnectionParameters,
    SpiralClient,
    Transport,
    type OmitEach,
    type SpiralConnectionInput,
    type TransportOptions,
} from "../../common";
import {GrpcTransport} from "../transports/grpc/transport";


export type SpiralGrpcParameters = OmitEach<SpiralConnectionInput, "transport">;


export class SpiralGrpcClient extends SpiralClient {

    constructor(parameters: SpiralGrpcParameters, options: TransportOptions = {}) {
        super(new GrpcTransport(
            parseConnectionParameters(
                {
                    ...parameters,
                    transport: Transport.GRPC,
                },
            ),
            options,
        ));
    }

}
