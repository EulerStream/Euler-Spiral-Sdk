import type {SpiralError} from "../errors";
import {
    SpiralClientEvent,
    type ClientCloseCode,
    type CommandInput,
    type CommandName,
    type Platform,
    type ResultOf,
    type SpiralEvent,
    type SpiralEvents,
    type SubscribeOptions,
    type SubscribeResult,
    type SubscriptionsResult,
    type TikTokMessages,
    type UnsubscribeResult,
} from "../schemas";
import {PLATFORM_NAMES} from "../utilities";
import {BaseClient} from "./base-client";


const KNOWN_EVENTS = new Set<string>(Object.values(SpiralClientEvent));

export type SpiralClientListeners = {
    open: () => void;
    close: (code: ClientCloseCode, reason: string) => void;
    error: (error: SpiralError) => void;
    /** Every event, before the one named for it */
    frame: (event: SpiralEvent) => void;
    /** An event this version of the package has no name for */
    unknown: (event: SpiralEvent) => void;
} & { [K in keyof SpiralEvents]: (event: SpiralEvent<K, SpiralEvents[K]>) => void }
    // TikTok's own messages, whether one arrived on its own or as what a global event was made from
    & { [M in keyof TikTokMessages]: (event: SpiralEvent<M, TikTokMessages[M]>) => void };

/**
 * One connection to Spiral, over the transport its subclass is named for. It emits each event under the event's own name.
 */
export abstract class SpiralClient extends BaseClient<SpiralEvent, SpiralClientListeners> {

    public send<K extends CommandName>(type: K, command: CommandInput<K>): Promise<ResultOf<K>> {
        return this.transport.sendCommand(
            type,
            command,
        );
    }

    /**
     * Subscribe to a room
     *
     * @param platform The platform it is on
     * @param channel The creator's username, or what the platform names the room by
     * @param options That platform's options
     */
    public subscribe<P extends Platform>(platform: P, channel: string, options?: SubscribeOptions[P]): Promise<SubscribeResult> {
        return this.send(
            "SubscribeCommand",
            {
                platform,
                channel,
                ...(options && {
                    [PLATFORM_NAMES[platform]]: options,
                }),
            },
        );
    }

    public unsubscribe(platform: Platform, channel: string): Promise<UnsubscribeResult> {
        return this.send(
            "UnsubscribeCommand",
            {
                platform,
                channel,
            },
        );
    }

    public subscriptions(): Promise<SubscriptionsResult> {
        return this.send(
            "SubscriptionsCommand",
            {},
        );
    }

    protected dispatch(event: SpiralEvent): void {

        this.emitNamed(
            "frame",
            event,
        );
        this.emitNamed(
            KNOWN_EVENTS.has(event.type) || event.type.startsWith("TikTok") ? event.type : "unknown",
            event,
        );

        const { tiktok } = (event.payload ?? {}) as {tiktok?: {method?: string; payload?: unknown}};

        if (tiktok?.method) {
            this.emitNamed(
                tiktok.method,
                {
                    type: tiktok.method,
                    context: event.context,
                    payload: tiktok.payload,
                },
            );
        }

    }

}
