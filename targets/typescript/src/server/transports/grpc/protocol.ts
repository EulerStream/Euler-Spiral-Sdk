import type {MethodDefinition} from "@grpc/grpc-js";
import {SpiralGatewayDefinition} from "./generated/v1/protocol/gateway";


export const SPIRAL_GATEWAY_PACKAGE = SpiralGatewayDefinition.fullName.slice(
    0,
    SpiralGatewayDefinition.fullName.lastIndexOf("."),
);

export {SpiralGatewayDefinition};

type GatewayMethodName = typeof SpiralGatewayDefinition.methods[keyof typeof SpiralGatewayDefinition.methods]["name"];


// Every message crosses as bytes: the gateway encodes a payload once for every client it goes to
const toBuffer = (bytes: Uint8Array): Buffer => Buffer.from(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
);
const sameBytes = (bytes: Buffer): Uint8Array => bytes;

export const spiralGatewayService = Object.fromEntries(
    Object.values(SpiralGatewayDefinition.methods).map(({ name, requestStream, responseStream }) => [
        name,
        {
            path: `/${SpiralGatewayDefinition.fullName}/${name}`,
            requestStream,
            responseStream,
            requestSerialize: toBuffer,
            requestDeserialize: sameBytes,
            responseSerialize: toBuffer,
            responseDeserialize: sameBytes,
        },
    ]),
) as Record<GatewayMethodName, MethodDefinition<Uint8Array, Uint8Array>>;
