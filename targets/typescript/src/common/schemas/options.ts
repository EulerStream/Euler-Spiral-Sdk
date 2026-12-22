import * as z from "zod/v4";
import type {
    EbaySubscribeCommandOptions,
    KickSubscribeCommandOptions,
    Platform,
    ShopeeSubscribeCommandOptions,
    TikTokSubscribeCommandOptions,
    TwitchSubscribeCommandOptions,
    WhatnotSubscribeCommandOptions,
    YouTubeSubscribeCommandOptions,
} from "./generated/events";


// The words a connection's URL carries. A caller of the SDK writes these enums; a URL written by hand has the words themselves.
export enum Transport {
    WSS = "wss",
    SSE = "sse",
    GRPC = "grpc",
}

export enum ConnectionMode {
    DIRECT = "direct",
    MULTIPLEXED = "multiplexed",
    LEGACY = "legacy",
}

export enum WebcastPlatform {
    MOBILE = "mobile",
    WEB = "web",
}

export enum PlatformName {
    KICK = "kick",
    TIKTOK = "tiktok",
    TWITCH = "twitch",
    YOUTUBE = "youtube",
    SHOPEE = "shopee",
    WHATNOT = "whatnot",
    EBAY = "ebay",
}


// A value that is written into a cookie header: one that could end its pair and start another is refused
export const CookieValueSchema = z.string().min(1).regex(
    /^[^;,=\s\u0000-\u001f\u007f]+$/,
    "not a valid cookie value",
);

const CookieSchema = z.object(
    {
        sessionId: CookieValueSchema,
        ttTargetIdc: CookieValueSchema,
    },
).catchall(z.string());

export const OAuthTokenSchema = z.string().regex(
    /^[a-f0-9]{64}$/i,
    "not a valid OAuth token",
);

// A caller writes a boolean, a URL carries its text
const BooleanOptionSchema = z.union([z.boolean(), z.stringbool()]);

// An option a URL leaves out takes the legacy contract's default
export const TikTokOptionsSchema = z.object(
    {
        normalizeUniqueId: BooleanOptionSchema.default(true),
        useEnterpriseApi: BooleanOptionSchema.default(false),
        webcastPlatform: z.enum(WebcastPlatform).default(WebcastPlatform.WEB),
        cookies: CookieSchema.optional(),
        /** An access token of a TikTok OAuth app, in place of the cookies of the session it stands for */
        oAuthToken: OAuthTokenSchema.optional(),
    },
).refine(
    (options) => options.cookies === undefined || options.oAuthToken === undefined,
    {
        error: "You must provide either 'cookies' or 'oAuthToken', but not both.",
        path: ["oAuthToken"],
    },
);

export const ShopeeRegionSchema = z.enum(
    [
        "TH",
        "SG",
        "MY",
        "ID",
        "VN",
        "PH",
        "TW",
        "BR",
        "MX",
        "CL",
        "CO",
    ],
);

export type ShopeeRegion = z.infer<typeof ShopeeRegionSchema>;

export const ShopeeOptionsSchema = z.object(
    {
        region: ShopeeRegionSchema.default("TH"),
    },
);

export const EbayRegionSchema = z.enum(
    [
        "US",
        "GB",
        "CA",
        "AU",
        "FR",
        "DE",
        "IT",
        "ES",
    ],
);

export type EbayRegion = z.infer<typeof EbayRegionSchema>;

export const EbayOptionsSchema = z.object(
    {
        region: EbayRegionSchema.default("US"),
    },
);


export interface TikTokSessionCookies {
    sessionId: string;
    ttTargetIdc: string;
}

/** What a subscribe may say beside the channel, by platform. An option left out takes its default */
export interface SubscribeOptions {
    [Platform.PLATFORM_TIKTOK]: Partial<TikTokSubscribeCommandOptions>;
    [Platform.PLATFORM_TWITCH]: Partial<TwitchSubscribeCommandOptions>;
    [Platform.PLATFORM_KICK]: Partial<KickSubscribeCommandOptions>;
    [Platform.PLATFORM_YOUTUBE]: Partial<YouTubeSubscribeCommandOptions>;
    [Platform.PLATFORM_SHOPEE]: Partial<ShopeeSubscribeCommandOptions>;
    [Platform.PLATFORM_WHATNOT]: Partial<WhatnotSubscribeCommandOptions>;
    [Platform.PLATFORM_EBAY]: Partial<EbaySubscribeCommandOptions>;
}
