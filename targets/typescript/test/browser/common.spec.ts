import {describe, expect, it} from "vitest";
import {
    ConnectionMode,
    createConnectionUrl,
    PlatformName,
    readSpiralEvent,
    Transport,
    WebcastPlatform,
    type SpiralConnectionParameters,
} from "@eulerstream/euler-spiral-sdk/browser";

const EVENT = {
    type: "GlobalMessageSentEvent",
    context: {
        channel: "xqc",
    },
    payload: {
        text: "héllo 👋",
    },
};

describe("common in a browser", () => {
    it("reads an event from text and from the text's bytes", () => {
        const text = JSON.stringify(EVENT);

        expect(readSpiralEvent(text)).toEqual(EVENT);
        expect(readSpiralEvent(new TextEncoder().encode(text))).toEqual(EVENT);
    });

    it("builds a connection URL with the room on the path", () => {
        const parameters: SpiralConnectionParameters = {
            mode: ConnectionMode.DIRECT,
            transport: Transport.SSE,
            auth: {
                jwtKey: "j",
            },
            platform: PlatformName.TIKTOK,
            uniqueId: "user",
            options: {
                normalizeUniqueId: true,
                useEnterpriseApi: false,
                webcastPlatform: WebcastPlatform.WEB,
            },
        };
        const url = createConnectionUrl(parameters);

        expect(url.toString()).toBe(
            "https://spiral.eulerstream.com/tiktok/@user?transport=sse&auth.jwtKey=j&mode=direct"
            + "&options.normalizeUniqueId=true&options.useEnterpriseApi=false&options.webcastPlatform=web",
        );
    });
});
