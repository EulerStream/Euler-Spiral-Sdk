import type {SpiralClientEvent} from "@eulerstream/euler-spiral-sdk/browser";
import type {SpiralNamedEvent} from "../core/connection";
import {compareRoomEvents, type SpiralRoomEvent, useRoomEvent} from "./use-room-event";
import {useRoomState} from "./use-room-state";


/**
 * Hook for the last event of a type from the rooms of the SpiralRoomProvider above, e.g. the latest follower
 *
 * @param name The event's name, e.g. SpiralClientEvent.GLOBAL_USER_FOLLOWED
 * @returns The event and the room it came from. Undefined until one has come
 */
export function useLatestEvent<K extends SpiralClientEvent>(name: K): SpiralRoomEvent<K> | undefined {

    // The last one of each room, under the event's name
    const [latest, update] = useRoomState<SpiralNamedEvent<K>>(`latest:${name}`);

    // Keep each one as it comes, in place of its room's one before
    useRoomEvent(
        name,
        (event, room) => update(
            room,
            () => event,
        ),
    );

    // Of the rooms' last ones, the one that was sent last
    const sent = [...latest].map(([room, event]) => (
        {
            room,
            event,
        }
    ));

    return sent.sort(compareRoomEvents).at(-1);

}
