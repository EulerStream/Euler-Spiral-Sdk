import {Metadata, status} from "@grpc/grpc-js";
import type {z} from "zod/v4";
import {ClientCloseCode, TikTokClientCloseCode} from "../../../common";
import type {GrpcMetadataSchema, GrpcTrailersSchema} from "./schemas";


export function buildGrpcMetadata(values: z.input<typeof GrpcMetadataSchema> | z.output<typeof GrpcTrailersSchema>): Metadata {

    const metadata = new Metadata();

    for (const [key, value] of Object.entries(values)) {
        if (value !== undefined) {
            metadata.set(
                key,
                String(value),
            );
        }
    }

    return metadata;

}


const STATUS_BY_CLOSE_CODE = new Map<number, status>([
    [ClientCloseCode.CLIENT_CLOSE_CODE_NORMAL, status.OK],
    [ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_OPTIONS, status.INVALID_ARGUMENT],
    [ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH, status.UNAUTHENTICATED],
    [ClientCloseCode.CLIENT_CLOSE_CODE_NO_PERMISSION, status.PERMISSION_DENIED],
    [TikTokClientCloseCode.TIKTOK_CLIENT_CLOSE_CODE_NOT_LIVE, status.NOT_FOUND],
    [TikTokClientCloseCode.TIKTOK_CLIENT_CLOSE_CODE_LIVE_RESTRICTED, status.PERMISSION_DENIED],
    [ClientCloseCode.CLIENT_CLOSE_CODE_TOO_MANY_CONNECTIONS, status.RESOURCE_EXHAUSTED],
    [ClientCloseCode.CLIENT_CLOSE_CODE_MAX_LIFETIME_EXCEEDED, status.UNAVAILABLE],
    [ClientCloseCode.CLIENT_CLOSE_CODE_INTERNAL_SERVER_ERROR, status.INTERNAL],
]);

const CLOSE_CODE_BY_STATUS = new Map<status, ClientCloseCode>([
    [status.OK, ClientCloseCode.CLIENT_CLOSE_CODE_NORMAL],
    [status.INVALID_ARGUMENT, ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_OPTIONS],
    [status.UNAUTHENTICATED, ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH],
    [status.PERMISSION_DENIED, ClientCloseCode.CLIENT_CLOSE_CODE_NO_PERMISSION],
    [status.RESOURCE_EXHAUSTED, ClientCloseCode.CLIENT_CLOSE_CODE_TOO_MANY_CONNECTIONS],
]);

export function grpcStatusOfCloseCode(code: number): status {
    return STATUS_BY_CLOSE_CODE.get(code) ?? status.UNKNOWN;
}

// Only for a status that arrives without the close code trailer, e.g. a stream cut by a stopping process
export function closeCodeOfGrpcStatus(code: status): ClientCloseCode {
    return CLOSE_CODE_BY_STATUS.get(code) ?? ClientCloseCode.CLIENT_CLOSE_CODE_INTERNAL_SERVER_ERROR;
}
