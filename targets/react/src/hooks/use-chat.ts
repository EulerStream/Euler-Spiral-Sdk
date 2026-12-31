import {SpiralClientEvent} from "@eulerstream/euler-spiral-sdk/browser";
import type {SpiralNamedEvent} from "../core/connection";
import {compareRoomEvents, type SpiralRoomEvent, useRoomEvent} from "./use-room-event";
import {useRoomState} from "./use-room-state";


export interface ChatOptions {
    /** How many messages are kept, the oldest dropped first */
    limit?: number;
}


const DEFAULT_LIMIT = 50;


/**
 * Hook for the chat of the rooms of the SpiralRoomProvider above, as one list
 *
 * @param options How many messages to keep
 * @returns The latest messages, oldest first, without those that were deleted and those of users who were banned
 */
export function useChat({ limit = DEFAULT_LIMIT }: ChatOptions = {}): SpiralRoomEvent<SpiralClientEvent.GLOBAL_MESSAGE_SENT>[] {

    // The latest messages of each room
    const [messages, update] = useRoomState<SpiralNamedEvent<SpiralClientEvent.GLOBAL_MESSAGE_SENT>[]>(`chat:${limit}`);

    // Keep each message, dropping its room's oldest past the limit
    useRoomEvent(
        SpiralClientEvent.GLOBAL_MESSAGE_SENT,
        (event, room) => update(
            room,
            (kept = []) => [...kept, event].slice(-limit),
        ),
    );

    // Drop a message its room deleted
    useRoomEvent(
        SpiralClientEvent.GLOBAL_MESSAGE_DELETED,
        ({ payload }, room) => update(
            room,
            (kept = []) => kept.filter((message) => message.context.platformContext?.platformEventId !== payload.messageId),
        ),
    );

    // Drop every message of a user their room banned
    useRoomEvent(
        SpiralClientEvent.GLOBAL_USER_BANNED,
        ({ payload }, room) => update(
            room,
            (kept = []) => kept.filter((message) => message.payload.user?.id !== payload.user?.id),
        ),
    );

    // Put the rooms' messages in one list, in the order they were sent
    const merged = [...messages].flatMap(([room, events]) => events.map((event) => (
        {
            room,
            event,
        }
    )));

    return merged.sort(compareRoomEvents).slice(-limit);

}
