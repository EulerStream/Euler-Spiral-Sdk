// What the mock gateway does for a connection, by the key it presents and the room it names. The gateway
// runs in Node and the specs in a browser, so this file imports nothing either side lacks.

export enum GatewayKey {
    VALID = "valid",
    REFUSED = "refused",
    SERVED_WITHOUT_CORS = "served-without-cors",
}

export enum GatewayRoom {
    CHAT = "chat",
    NATIVE = "native",
    LARGE = "large",
    ENDED = "ended",
}

export interface ObservedClose {
    code: number;
    reason: string;
}

export const CHAT_TEXT = "hello";
export const NATIVE_COMMENT = "hi from TikTok";
export const LARGE_TEXT_LENGTH = 3 * 1024 * 1024;
export const RAW_PUSH_FRAME = [1, 2, 3];
export const LEGACY_AGENT_ID = "agent-1";
export const LEGACY_GIFT_ID = 5655;
export const REFUSAL_REASON = "invalid credential";
export const ROOM_END_REASON = "TikTok stream ended";

// GET {CLOSES_PATH}?key=… answers the closes the gateway saw on the WebSocket connections that presented the key
export const CLOSES_PATH = "/closes";

declare module "vitest" {
    export interface ProvidedContext {
        gatewayHost: string;
    }
}
