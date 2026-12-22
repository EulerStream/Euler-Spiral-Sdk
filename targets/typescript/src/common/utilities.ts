import {decodeError, invalidOptions} from "./errors";
import {
    ConnectionMode,
    ConnectionSchema,
    Platform,
    PlatformName,
    Transport,
    type JsonObject,
    type SpiralConnectionInput,
    type SpiralConnectionParameters,
    type SpiralEvent,
} from "./schemas";


/** The JSON object a message holds, whichever side sent it */
export function parseJsonFrame(text: string): JsonObject {

    let frame: unknown;

    try {
        frame = JSON.parse(text);
    } catch (error) {
        throw decodeError(
            "Frame is not valid JSON",
            error,
        );
    }

    if (typeof frame !== "object" || frame === null || Array.isArray(frame)) {
        throw decodeError("Frame is not a JSON object");
    }

    return frame as JsonObject;

}

/** Read one message of a WebSocket or SSE connection */
export function readSpiralEvent(data: string | Uint8Array): SpiralEvent {

    const event = parseJsonFrame(typeof data === "string" ? data : new TextDecoder().decode(data));

    if (typeof event.type !== "string") {
        throw decodeError("Frame is not an event");
    }

    return event as unknown as SpiralEvent;

}


/**
 * Check a connection's parameters and fill in the options left out
 *
 * @param input A SpiralConnectionInput, or what a URL's query was read into
 */
export function parseConnectionParameters(input: unknown): SpiralConnectionParameters {

    const result = ConnectionSchema.safeParse(input);

    if (!result.success) {
        throw invalidOptions(
            result.error.issues.map((issue) => `${issue.path.join(".") || "parameters"}: ${issue.message}`).join("; "),
            result.error,
        );
    }

    return result.data;

}


/** A platform as commands and events name it, by the word a URL has for it */
export const PLATFORMS: Record<PlatformName, Platform> = {
    [PlatformName.TIKTOK]: Platform.PLATFORM_TIKTOK,
    [PlatformName.TWITCH]: Platform.PLATFORM_TWITCH,
    [PlatformName.KICK]: Platform.PLATFORM_KICK,
    [PlatformName.YOUTUBE]: Platform.PLATFORM_YOUTUBE,
    [PlatformName.SHOPEE]: Platform.PLATFORM_SHOPEE,
    [PlatformName.WHATNOT]: Platform.PLATFORM_WHATNOT,
    [PlatformName.EBAY]: Platform.PLATFORM_EBAY,
};

/** The reverse of PLATFORMS. A command also has a platform's options under this word */
export const PLATFORM_NAMES = Object.fromEntries(
    Object.entries(PLATFORMS).map(([name, platform]) => [platform, name]),
) as Record<Platform, PlatformName>;


export const DEFAULT_HOSTNAME = "spiral.eulerstream.com";

/** A local host is reached without TLS */
export function isLocalHost(hostname: string): boolean {
    return hostname.startsWith("127.0.0.1") || hostname.startsWith("localhost");
}

export function buildOrigin(scheme: "ws" | "http", hostname: string): string {
    return `${scheme}${isLocalHost(hostname) ? "" : "s"}://${hostname}`;
}

/**
 * Nested parameters as a query string with dot-separated keys, i.e. {auth: {apiKey: "x"}} -> auth.apiKey=x
 */
export function buildQuery(parameters: object, prefix: string = "", query: URLSearchParams = new URLSearchParams()): URLSearchParams {

    for (const [key, value] of Object.entries(parameters)) {
        if (typeof value === "object" && value !== null) {
            buildQuery(
                value,
                `${prefix}${key}.`,
                query,
            );
        } else if (value !== undefined) {
            query.set(
                `${prefix}${key}`,
                String(value),
            );
        }
    }

    return query;

}

/**
 * The URL a connection is opened with. A direct connection's room is its path, `/{platform}/@{uniqueId}`, with one `@`
 * whether or not the unique id has its own.
 *
 * @param input The connection's parameters. An option left out takes its default
 * @param hostname The gateway's host
 */
export function createConnectionUrl(input: SpiralConnectionInput, hostname: string = DEFAULT_HOSTNAME): URL {

    const parameters = parseConnectionParameters(input);
    const url = new URL(buildOrigin(
        parameters.transport === Transport.SSE ? "http" : "ws",
        hostname,
    ));
    const query = buildQuery(parameters);

    if (parameters.mode === ConnectionMode.DIRECT) {
        url.pathname = `/${parameters.platform}/@${encodeURIComponent(parameters.uniqueId.replace(
            /^@/,
            "",
        ))}`;
        query.delete("platform");
        query.delete("uniqueId");
    }

    url.search = query.toString();

    return url;

}
