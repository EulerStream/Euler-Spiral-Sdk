import type {
    CommandContext,
    EventFrameContext,
    SubscribeCommand,
    SubscribeResult,
    SubscriptionsCommand,
    SubscriptionsResult,
    UnsubscribeCommand,
    UnsubscribeResult,
} from "./generated/events";
import type {TikTokMessages} from "./generated/events/webcast-map";


export * from "./generated/events";
export * from "./generated/events/event-map";
export * from "./generated/events/webcast-map";

export type JsonObject = Record<string, unknown>;

/** One event as the gateway sends it: its name, where it came from, and what it says */
export interface SpiralEvent<K extends string = string, P = unknown> {
    type: K;
    context: EventFrameContext;
    payload: P;
}


// The types of what a client is sent otherwise than its message in the protocol says

/**
 * The TikTok message a global event was made from. Its method names it, and so says what its payload is.
 */
export type TikTokWebcastMessage = {
    [M in keyof TikTokMessages]: {
        method: M;
        msgId?: string;
        payload: TikTokMessages[M];
    }
}[keyof TikTokMessages];


interface Commands {
    SubscribeCommand: SubscribeCommand;
    UnsubscribeCommand: UnsubscribeCommand;
    SubscriptionsCommand: SubscriptionsCommand;
}

interface Results {
    SubscribeCommand: SubscribeResult;
    UnsubscribeCommand: UnsubscribeResult;
    SubscriptionsCommand: SubscriptionsResult;
}

export type CommandName = keyof Commands;
export type ResultOf<K extends CommandName> = Results[K];

/** A command's fields, but for the context the client fills in */
export type CommandInput<K extends CommandName> = Omit<Commands[K], "context">;

/** The gateway's answer to a command, matched to it by the correlation id the command was sent with */
export interface GlobalCommandEvent {
    context: CommandContext | undefined;
    /** e.g. SubscribeResult */
    type: string;
    payload: Results[CommandName];
}
