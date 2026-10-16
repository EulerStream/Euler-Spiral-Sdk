// What a message is called on every platform, or what it is where TikTok's name does not say
const NAMES: Readonly<Record<string, string>> = {
    WebcastChatMessage: "TikTokChatMessageEvent",
    WebcastImDeleteMessage: "TikTokMessageDeletedEvent",
    WebcastRoomPinMessage: "TikTokMessagePinnedEvent",
    WebcastRoomUserSeqMessage: "TikTokViewerCountEvent",
};

// What is changed in every other name
const NAME_CHANGES: readonly [from: RegExp, to: string][] = [
    [/^Webcast/, "TikTok"],
    [/Linkmic/g, "LinkMic"],
    [/(Message)?$/, "Event"],
];

/** The name a client is sent a TikTok message under: WebcastGiftMessage is TikTokGiftEvent. The legacy contract keeps TikTok's own */
export function mapTikTokName(name: string): string {
    return NAMES[name] ?? NAME_CHANGES.reduce(
        (mapped, [from, to]) => mapped.replace(
            from,
            to,
        ),
        name,
    );
}
