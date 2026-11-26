import type {JsonObject} from "../../../common";
import {CommandFrame, EventFrame} from "./generated/v1/protocol/gateway";
import {EventFrameContext} from "./generated/v1/protocol/framing";
import type {GrpcCommand, GrpcEvent} from "./schemas";


export function encodeEventPayload(payload: JsonObject): Uint8Array {
    return EventFrame.encode(
        {
            type: "",
            context: undefined,
            payload,
        },
    ).finish();
}

export function encodeEventFrame(type: string, context: EventFrameContext, encodedPayload: Uint8Array): Uint8Array {
    const head = EventFrame.encode(
        {
            type,
            context,
            payload: undefined,
        },
    ).finish();

    return Buffer.concat([head, encodedPayload]);
}

export function decodeEventFrame(bytes: Uint8Array): GrpcEvent {
    const { type, context, payload } = EventFrame.decode(bytes);

    return {
        type,
        context: context && EventFrameContext.toJSON(context),
        payload: payload ?? {},
    };
}

export function encodeCommandFrame(command: GrpcCommand): Uint8Array {
    return CommandFrame.encode(command).finish();
}

export function decodeCommandFrame(bytes: Uint8Array): GrpcCommand {
    const { type, payload } = CommandFrame.decode(bytes);

    return {
        type,
        payload: payload ?? {},
    };
}
