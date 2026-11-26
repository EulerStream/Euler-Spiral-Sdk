import {z} from "zod/v4";
import type {JsonObject} from "../../../common";


/** A frame's contents, all of it JSON: an enum in the context is its name, as it is in the payload */
export interface GrpcEvent {
    type: string;
    context: unknown;
    payload: JsonObject;
}

export interface GrpcCommand {
    type: string;
    payload: JsonObject;
}


// HTTP/2 joins a key that was sent twice with a comma, which no key has
const CallKeySchema = z.string().regex(/^[^,]+$/);

/** What a client sends with a call. One without a key is still read, for the gateway to refuse as unauthenticated */
export const GrpcMetadataSchema = z.object(
    {
        "x-api-key": CallKeySchema.optional(),
        "x-jwt-key": CallKeySchema.optional(),
    },
).refine((metadata) => metadata["x-api-key"] === undefined || metadata["x-jwt-key"] === undefined);

/** What the gateway ends a call with */
export const GrpcTrailersSchema = z.object(
    {
        "spiral-close-code": z.coerce.number().int(),
    },
);
