import {status} from "@grpc/grpc-js";
import {describe, expect, it} from "vitest";
import {closeCodeOfGrpcStatus, grpcStatusOfCloseCode, SPIRAL_GATEWAY_PACKAGE, spiralGatewayService} from "../../src/server";

describe("spiralGatewayService", () => {
    it("takes its paths and streaming flags from the generated definition", () => {
        expect(spiralGatewayService.Direct).toMatchObject(
            {
                path: "/com.eulerstream.spiral.v1.protocol.SpiralGateway/Direct",
                requestStream: false,
                responseStream: true,
            },
        );
        expect(spiralGatewayService.Multiplexed).toMatchObject(
            {
                path: "/com.eulerstream.spiral.v1.protocol.SpiralGateway/Multiplexed",
                requestStream: true,
                responseStream: true,
            },
        );
        expect(SPIRAL_GATEWAY_PACKAGE).toBe("com.eulerstream.spiral.v1.protocol");
    });

    it.each(["Direct", "Multiplexed"] as const)("passes every %s message through as the same bytes", (method) => {
        const bytes = new Uint8Array([8, 150, 1]);
        const { requestSerialize, requestDeserialize, responseSerialize, responseDeserialize } = spiralGatewayService[method];

        expect([...requestDeserialize(requestSerialize(bytes))]).toEqual([8, 150, 1]);
        expect([...responseDeserialize(responseSerialize(bytes))]).toEqual([8, 150, 1]);
    });
});

describe("close codes and gRPC statuses", () => {
    it.each([
        [1000, status.OK],
        [4400, status.INVALID_ARGUMENT],
        [4401, status.UNAUTHENTICATED],
        [4403, status.PERMISSION_DENIED],
        [4404, status.NOT_FOUND],
        [4423, status.PERMISSION_DENIED],
        [4429, status.RESOURCE_EXHAUSTED],
        [4555, status.UNAVAILABLE],
        [1011, status.INTERNAL],
        [4999, status.UNKNOWN],
    ])("maps close code %i to its gRPC status", (code, expected) => {
        expect(grpcStatusOfCloseCode(code)).toBe(expected);
    });

    it.each([
        [status.OK, 1000],
        [status.INVALID_ARGUMENT, 4400],
        [status.UNAUTHENTICATED, 4401],
        [status.PERMISSION_DENIED, 4403],
        [status.RESOURCE_EXHAUSTED, 4429],
        [status.UNAVAILABLE, 1011],
        [status.CANCELLED, 1011],
    ])("maps a bare gRPC status %i to a close code", (code, expected) => {
        expect(closeCodeOfGrpcStatus(code)).toBe(expected);
    });
});
