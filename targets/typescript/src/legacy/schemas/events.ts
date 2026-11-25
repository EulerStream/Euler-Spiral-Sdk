import type {ClientCloseCode, TikTokClientCloseCode, WebcastMessagesV1, WebcastMessagesV2, WebcastMessagesV3} from "../../common";
import type {LegacySchemaVersion, WebSocketFeatureFlags} from "./options";


export type LegacyCloseCode = ClientCloseCode | TikTokClientCloseCode;

// Only these keys reach a legacy client's roomInfo event
export interface TikTokLiveUser {
    raw: TikTokLiveRaw | null | undefined;
    roomInfo?: TikTokLiveRoomInfo;
    user?: TikTokLiveUserInfo;
    uniqueId: string;
}

export interface TikTokLiveRaw {
    note?: unknown;
}

export interface TikTokLiveRoomInfo {
    status?: number;
    isLive?: boolean;
    id?: string;
    coverUrl?: string;
    title?: string;
    startTime?: number;
    currentViewers?: number;
    totalViewers?: number;
    hlsPullUrl?: string;
    flvPullUrl?: string;
    hlsPullUrlLd?: string;
    flvPullUrlLd?: string;
}

export interface TikTokLiveUserInfo {
    avatarUrl?: string;
    nickname?: string;
    secUid?: string;
    numericUid?: string;
    signature?: string;
    isVerified?: boolean;
    following?: number;
    followers?: number;
    uniqueId: string;
}

/** TikTok's messages as each schema version has them, which is what this contract sends */
export interface LegacyWebcastMessages {
    v1: WebcastMessagesV1;
    v2: WebcastMessagesV2;
    v3: WebcastMessagesV3;
}

export type RoomInfoEvent = {
    type: "roomInfo";
    data: TikTokLiveUser;
};

export type SuperFanEvent<V extends LegacySchemaVersion> = {
    type: "superFan";
    data: LegacyWebcastMessages[V]["WebcastBarrageMessage"];
};

export type TikTokConnectEvent = {
    type: "tiktok.connect";
    data: {
        agentId: string;
    };
};

export type TikTokDisconnectEvent = {
    type: "tiktok.disconnect";
    data: {
        reason: LegacyCloseCode;
    };
};

export type TikTokRawBytesEvent = {
    type: "tiktok.rawBytes";
    data: {
        raw: string;
    };
};

export type DecodeErrorEvent = {
    type: "decodeError";
    data: {
        message: string;
    };
};

export type WorkerInfoEvent = {
    type: "workerInfo";
    data: {
        webSocketId: string;
        schemaVersion: LegacySchemaVersion;
        features: WebSocketFeatureFlags;
        isLoggedIn: boolean;
    };
};

export enum SystemMessageLevel {
    WARNING = "warning",
}

/**
 * Something the gateway has to say about the connection itself, such as an option it accepts and no longer acts on
 */
export type SystemMessageEvent = {
    type: "systemMessage";
    data: {
        level: SystemMessageLevel;
        message: string;
    };
};

export type LegacyCustomEvent<V extends LegacySchemaVersion> =
    | RoomInfoEvent
    | SystemMessageEvent
    | SuperFanEvent<V>
    | TikTokConnectEvent
    | TikTokDisconnectEvent
    | TikTokRawBytesEvent
    | DecodeErrorEvent
    | WorkerInfoEvent;

export type LegacyWebcastEvent<V extends LegacySchemaVersion> = {
    [M in keyof LegacyWebcastMessages[V] & string]: {type: M; data: LegacyWebcastMessages[V][M]}
}[keyof LegacyWebcastMessages[V] & string];

/**
 * One event as the legacy gateway emits it: a Webcast message decoded with schema V, or one of the custom events
 */
export type DecodedData<V extends LegacySchemaVersion> = LegacyWebcastEvent<V> | LegacyCustomEvent<V>;

export type ClientMessageBundle<V extends LegacySchemaVersion> = {
    timestamp: number;
    messages: DecodedData<V>[];
};

export type LegacyFrame<V extends LegacySchemaVersion> = DecodedData<V> | ClientMessageBundle<V>;
