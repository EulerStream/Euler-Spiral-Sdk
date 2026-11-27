import {
    Metadata,
    Server,
    ServerCredentials,
    status,
    type ServerDuplexStream,
    type ServerWritableStream,
} from "@grpc/grpc-js";
import type {ReceivedCommand} from "../support/mock-gateway";
import {decodeCommandFrame, grpcStatusOfCloseCode, spiralGatewayService, type GrpcCommand} from "../../src/server";

type DirectCall = ServerWritableStream<Uint8Array, Uint8Array>;
type MultiplexedCall = ServerDuplexStream<Uint8Array, Uint8Array>;
type MockCall = DirectCall | MultiplexedCall;

export type GrpcCommandHandler = (command: ReceivedCommand, reply: (frame: Uint8Array) => void) => void;

export interface MockGrpcGatewayOptions {
    refuseWith?: number;
    onCommand?: GrpcCommandHandler;
}

export interface MockGrpcGateway {
    address: string;
    directRequests: GrpcCommand[];
    metadata: Metadata[];

    push(frame: Uint8Array): void;

    closeAll(code: number, reason: string): void;

    stop(): Promise<void>;
}

function closeCall(call: MockCall, code: number, reason: string): void {

    const trailer = new Metadata();
    trailer.set(
        "spiral-close-code",
        String(code),
    );
    const grpcStatus = grpcStatusOfCloseCode(code);

    if (grpcStatus === status.OK) {
        call.end(trailer);
        return;
    }

    call.emit(
        "error",
        {
            code: grpcStatus,
            details: reason,
            metadata: trailer,
        },
    );

}

export async function startMockGrpcGateway(options: MockGrpcGatewayOptions = {}): Promise<MockGrpcGateway> {

    const server = new Server();
    const calls = new Set<MockCall>();
    const directRequests: GrpcCommand[] = [];
    const metadata: Metadata[] = [];

    const accept = (call: MockCall): boolean => {
        metadata.push(call.metadata);

        if (options.refuseWith !== undefined) {
            closeCall(
                call,
                options.refuseWith,
                "refused",
            );
            return false;
        }

        calls.add(call);
        call.on(
            "cancelled",
            () => calls.delete(call),
        );
        call.sendMetadata(new Metadata());
        return true;
    };

    server.addService(spiralGatewayService, {
        Direct: (call: DirectCall) => {
            directRequests.push(decodeCommandFrame(call.request));
            accept(call);
        },
        Multiplexed: (call: MultiplexedCall) => {
            if (!accept(call)) {
                return;
            }

            call.on(
                "data",
                (bytes: Uint8Array) => options.onCommand?.(
                    decodeCommandFrame(bytes) as unknown as ReceivedCommand,
                    (frame) => call.write(frame),
                ),
            );
            call.on("end", () => {
                calls.delete(call);
                call.end();
            });
        },
    });

    const port = await new Promise<number>((resolve, reject) => {
        server.bindAsync(
            "127.0.0.1:0",
            ServerCredentials.createInsecure(),
            (error, bound) => (error ? reject(error) : resolve(bound)),
        );
    });

    return {
        address: `127.0.0.1:${port}`,
        directRequests,
        metadata,
        push: (frame) => calls.forEach((call) => call.write(frame)),
        closeAll: (code, reason) => {
            calls.forEach((call) => closeCall(
                call,
                code,
                reason,
            ));
            calls.clear();
        },
        stop: async () => server.forceShutdown(),
    };

}
