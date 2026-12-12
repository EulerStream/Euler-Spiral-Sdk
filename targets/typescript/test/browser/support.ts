import {inject} from "vitest";
import {CLOSES_PATH, GatewayKey, type ObservedClose} from "./mock-gateway-contract";


export const gatewayHost = inject("gatewayHost");

// The WebSocket API's own code for a close frame that carried none
export const NO_STATUS_CLOSE_CODE = 1005;

interface CloseEmitter {
    once(event: "close", listener: (code: number, reason: string) => void): unknown;
}


// A key of the test's own, so the gateway can be asked what it saw on that one connection
export function createKey(): string {
    return `${GatewayKey.VALID}-${crypto.randomUUID()}`;
}

export function nextClose(client: CloseEmitter): Promise<ObservedClose> {
    return new Promise((resolve) => client.once(
        "close",
        (code, reason) => resolve(
            {
                code,
                reason,
            },
        ),
    ));
}

export async function fetchCloses(key: string): Promise<ObservedClose[]> {

    const response = await fetch(`http://${gatewayHost}${CLOSES_PATH}?key=${encodeURIComponent(key)}`);

    return await response.json() as ObservedClose[];

}
