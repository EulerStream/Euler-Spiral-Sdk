import {z} from "zod/v4";
import {CookieValueSchema, OAuthTokenSchema, WebcastPlatform} from "../../common";


// The legacy contract is plain words, the same ones spiral puts on the wire
export type LegacySchemaVersion = "v1" | "v2" | "v3";
export type LegacyWebcastPlatform = `${WebcastPlatform}`;

export const LegacyDefaults = {
    hostname: "ws.eulerstream.com",
    ttTargetIdc: "useast1a",
    schemaVersion: "v2",
} as const;


const coerceBoolean = (fallback: boolean) =>
    z.enum(["true", "false", "1", "0"]).transform((value) => value === "true" || value === "1").default(fallback);

const coerceNumber = (min: number, max: number, fallback: number) =>
    z.string().transform(Number).pipe(z.number().min(min).max(max)).default(fallback);

/**
 * Feature flags of the legacy ws.eulerstream.com contract, as they ride on the query string (features.<flag>=…)
 */
export const WebSocketFeatureFlagsSchema = z.object(
    {
        // The order of the keys is the order of the paths in an "Invalid Options - …" refusal
        bundleEvents: coerceBoolean(true),
        rawMessages: coerceBoolean(false),
        normalizeUniqueId: coerceBoolean(true),
        schemaVersion: z.enum(["v1", "v2", "v3"]).default(LegacyDefaults.schemaVersion),
        includeRawBytes: coerceBoolean(false),
        useEnterpriseApi: coerceBoolean(false),
        webcastPlatform: z.enum(["web", "mobile"]).default("web"),
        enableTranscription: coerceBoolean(false),
        syntheticPresence: coerceBoolean(false),
        syntheticPresenceLeaveAfter: coerceNumber(
            60,
            3600,
            300,
        ),
        closeInactiveWebSocketAfter: coerceNumber(
            30,
            3600,
            60,
        ),
    },
);

export const WebSocketOptionsSchema = z.object(
    {
        uniqueId: z.string(),
        jwtKey: z.string().optional(),
        apiKey: z.string().optional(),
        features: WebSocketFeatureFlagsSchema.prefault({}),
        sessionId: CookieValueSchema.optional(),
        ttTargetIdc: CookieValueSchema.optional(),
        oAuthToken: OAuthTokenSchema.optional(),
    },
);

export type WebSocketFeatureFlags = z.output<typeof WebSocketFeatureFlagsSchema>;
export type ParsedWebSocketOptions = z.output<typeof WebSocketOptionsSchema>;

/**
 * What a client passes: the parsed shape with every feature optional
 */
export type WebSocketOptions = Omit<ParsedWebSocketOptions, "features"> & {
    features?: Partial<WebSocketFeatureFlags>;
};

/**
 * Client options whose schemaVersion carries the schema the emitted events are typed with
 */
export type LegacyClientOptions<S extends LegacySchemaVersion> = Omit<WebSocketOptions, "features"> & {
    features?: Partial<Omit<WebSocketFeatureFlags, "schemaVersion">> & {schemaVersion?: S};
};
