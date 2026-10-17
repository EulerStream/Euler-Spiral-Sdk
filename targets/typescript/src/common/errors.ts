import {SpiralErrorCode, type ClientCloseCode} from "./schemas";


export interface SpiralErrorOptions {
    cause?: unknown;
    closeCode?: ClientCloseCode;
}

export class SpiralError extends Error {

    public readonly closeCode: ClientCloseCode | undefined;

    constructor(public readonly code: SpiralErrorCode, message: string, options: SpiralErrorOptions = {}) {
        super(
            message,
            options,
        );
        this.name = "SpiralError";
        this.closeCode = options.closeCode;
    }

}

export function invalidOptions(message: string, cause?: unknown): SpiralError {
    return new SpiralError(
        SpiralErrorCode.SPIRAL_ERROR_CODE_INVALID_OPTIONS,
        message,
        {
            cause,
        },
    );
}

export function decodeError(message: string, cause?: unknown): SpiralError {
    return new SpiralError(
        SpiralErrorCode.SPIRAL_ERROR_CODE_DECODE,
        message,
        {
            cause,
        },
    );
}
