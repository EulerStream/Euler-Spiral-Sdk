import {SpiralError, SpiralErrorCode, type Platform, type SubscribeResult} from "@eulerstream/euler-spiral-sdk/browser";


export class MissingProviderError extends SpiralError {

    constructor(provider: string) {
        super(
            SpiralErrorCode.SPIRAL_ERROR_CODE_INVALID_OPTIONS,
            `No ${provider} above this component`,
        );
        this.name = "MissingProviderError";
    }

}

/** The connection had no token to open with: auth.jwtKey was empty, or what it calls for one gave none or threw */
export class MissingTokenError extends SpiralError {

    constructor(cause?: unknown) {
        super(
            SpiralErrorCode.SPIRAL_ERROR_CODE_INVALID_OPTIONS,
            "No token to connect with: auth.jwtKey gave none",
            {
                cause,
            },
        );
        this.name = "MissingTokenError";
    }

}

/** The gateway answered a subscribe, and its answer was no. A room that is offline is not one of these: that is a state of the room */
export class SubscribeRefusedError extends SpiralError {

    constructor(public readonly platform: Platform, public readonly channel: string, public readonly result: SubscribeResult) {
        super(
            SpiralErrorCode.SPIRAL_ERROR_CODE_UNSPECIFIED,
            `Subscribe to ${channel} on ${platform} was refused with ${result.code}${result.message ? `: ${result.message}` : ""}`,
        );
        this.name = "SubscribeRefusedError";
    }

}
