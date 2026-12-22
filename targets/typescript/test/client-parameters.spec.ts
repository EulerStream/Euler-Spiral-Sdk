import {describe, expect, it} from "vitest";
import {ConnectionMode, PlatformName, SpiralErrorCode, WebcastPlatform} from "../src/common";
import {SpiralSseClient, type SpiralSseParameters} from "../src/common";
import {SpiralWsClient, type SpiralWsParameters} from "../src/common";

const OPTIONS = {
    hostname: "localhost:1",
};
const AUTH = {
    jwtKey: "j",
};

function errorOf(fn: () => unknown): unknown {
    try {
        fn();
    } catch (error) {
        return error;
    }
    throw new Error("expected a throw");
}

function wsUrl(parameters: SpiralWsParameters): URL {
    return new SpiralWsClient(
        parameters,
        OPTIONS,
    ).transport.url;
}

// Node has no global EventSource; the client needs one to be made, not to be connected
class UnusedEventSource {
}

function sseUrl(parameters: SpiralSseParameters): URL {
    return new SpiralSseClient(
        parameters,
        {
            ...OPTIONS,
            EventSource: UnusedEventSource,
        },
    ).transport.url;
}

describe("the parameters of SpiralWsClient", () => {

    it("are the enums of the URL's words, with the transport filled in", () => {
        expect(wsUrl(
            {
                mode: ConnectionMode.MULTIPLEXED,
                auth: AUTH,
            },
        ).toString()).toBe("ws://localhost:1/?transport=wss&auth.jwtKey=j&mode=multiplexed");
    });

    it("name a room by its platform's name", () => {
        const url = wsUrl(
            {
                mode: ConnectionMode.DIRECT,
                auth: AUTH,
                platform: PlatformName.TWITCH,
                uniqueId: "xqc",
            },
        );

        expect(url.pathname).toBe("/twitch/@xqc");
    });

    it("put a room on the path, with a login beside its options under dotted keys", () => {
        const url = wsUrl(
            {
                mode: ConnectionMode.DIRECT,
                auth: AUTH,
                platform: PlatformName.TIKTOK,
                uniqueId: "tv_asahi_news",
                options: {
                    cookies: {
                        sessionId: "s",
                        ttTargetIdc: "useast1a",
                    },
                },
            },
        );

        expect(url.toString()).toBe(
            "ws://localhost:1/tiktok/@tv_asahi_news?transport=wss&auth.jwtKey=j&mode=direct"
            + "&options.normalizeUniqueId=true&options.useEnterpriseApi=false&options.webcastPlatform=web"
            + "&options.cookies.sessionId=s&options.cookies.ttTargetIdc=useast1a",
        );
    });

    it("take TikTok's on/off options as booleans", () => {
        const url = wsUrl(
            {
                mode: ConnectionMode.DIRECT,
                auth: AUTH,
                platform: PlatformName.TIKTOK,
                uniqueId: "tv_asahi_news",
                options: {
                    normalizeUniqueId: false,
                    useEnterpriseApi: true,
                    webcastPlatform: WebcastPlatform.MOBILE,
                },
            },
        );

        expect(url.searchParams.get("options.normalizeUniqueId")).toBe("false");
        expect(url.searchParams.get("options.useEnterpriseApi")).toBe("true");
        expect(url.searchParams.get("options.webcastPlatform")).toBe("mobile");
    });

    it("do not compile with a raw word, which a URL written by hand carries", () => {
        const raw: SpiralWsParameters = {
            // @ts-expect-error a caller of the SDK writes ConnectionMode.MULTIPLEXED
            mode: "multiplexed",
            auth: AUTH,
        };

        expect(wsUrl(raw)).toEqual(wsUrl(
            {
                mode: ConnectionMode.MULTIPLEXED,
                auth: AUTH,
            },
        ));
    });

    it("are refused as invalid options, naming the parameter, when a word is not known", () => {
        const error = errorOf(() => wsUrl(
            {
                mode: ConnectionMode.DIRECT,
                auth: AUTH,
                platform: PlatformName.TIKTOK,
                uniqueId: "tv_asahi_news",
                options: {
                    // @ts-expect-error desktop is not one of TikTok's platforms
                    webcastPlatform: "desktop",
                },
            },
        ));

        expect(error).toMatchObject(
            {
                code: SpiralErrorCode.SPIRAL_ERROR_CODE_INVALID_OPTIONS,
                message: expect.stringContaining("webcastPlatform"),
                cause: {
                    issues: [expect.objectContaining(
                        {
                            path: ["options", "webcastPlatform"],
                        },
                    )],
                },
            },
        );
    });

    it("take exactly one of an API key and a JWT, in the types and when they run", () => {
        const wrong: SpiralWsParameters[] = [
            {
                mode: ConnectionMode.MULTIPLEXED,
                // @ts-expect-error an API key and a JWT together
                auth: {
                    apiKey: "a",
                    jwtKey: "j",
                },
            },
            {
                mode: ConnectionMode.MULTIPLEXED,
                // @ts-expect-error neither of them
                auth: {},
            },
            {
                mode: ConnectionMode.MULTIPLEXED,
                // @ts-expect-error a key that may be missing
                auth: {
                    apiKey: undefined as string | undefined,
                },
            },
        ];

        for (const parameters of wrong) {
            expect(errorOf(() => wsUrl(parameters))).toMatchObject(
                {
                    code: SpiralErrorCode.SPIRAL_ERROR_CODE_INVALID_OPTIONS,
                    message: expect.stringContaining("You must provide either 'apiKey' or 'jwtKey', but not both."),
                },
            );
        }
    });

    it("do not compile without a direct connection's room, with a transport, or with another platform's region", () => {
        const wrong: SpiralWsParameters[] = [
            // @ts-expect-error a direct connection names its platform and uniqueId
            {
                mode: ConnectionMode.DIRECT,
                auth: AUTH,
            },
            {
                mode: ConnectionMode.MULTIPLEXED,
                auth: AUTH,
                // @ts-expect-error the client sets its own transport
                transport: "wss",
            },
            {
                mode: ConnectionMode.DIRECT,
                auth: AUTH,
                platform: PlatformName.SHOPEE,
                uniqueId: "shop",
                options: {
                    // @ts-expect-error US is an eBay region
                    region: "US",
                },
            },
        ];

        expect(wrong).toHaveLength(3);
    });
});

describe("the parameters of SpiralSseClient", () => {

    it("are the enums of the URL's words, with the transport filled in", () => {
        expect(sseUrl(
            {
                mode: ConnectionMode.DIRECT,
                auth: AUTH,
                platform: PlatformName.TWITCH,
                uniqueId: "xqc",
            },
        ).toString()).toBe("http://localhost:1/twitch/@xqc?transport=sse&auth.jwtKey=j&mode=direct");
    });

    it("refuse a multiplexed connection, in the types and when it runs", () => {
        const error = errorOf(() => sseUrl(
            {
                // @ts-expect-error SSE cannot carry the commands of a multiplexed connection
                mode: ConnectionMode.MULTIPLEXED,
                auth: AUTH,
            },
        ));

        expect(error).toMatchObject(
            {
                code: SpiralErrorCode.SPIRAL_ERROR_CODE_INVALID_OPTIONS,
                cause: {
                    issues: [expect.objectContaining(
                        {
                            path: ["transport"],
                        },
                    )],
                },
            },
        );
    });
});
