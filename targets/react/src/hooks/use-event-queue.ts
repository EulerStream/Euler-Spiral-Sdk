import {useEffect, useState} from "react";
import type {SpiralClientEvent} from "@eulerstream/euler-spiral-sdk/browser";
import {useSpiralRooms} from "../providers/spiral-room-provider";
import {type SpiralRoomEvent, useRoomEvent} from "./use-room-event";


export interface EventQueueOptions<K extends SpiralClientEvent> {
    /** How long each event is the current one, in milliseconds */
    duration: number;
    /** Whether an event may wait its turn. Every one may when this is left out */
    filter?: (queued: SpiralRoomEvent<K>) => boolean;
    /** Which of two waiting events goes first, read as Array.sort reads it. In the order they came when this is left out */
    compare?: (first: SpiralRoomEvent<K>, second: SpiralRoomEvent<K>) => number;
}

export interface EventQueue<K extends SpiralClientEvent> {
    /** The event whose turn it is, and the room it came from. Undefined when none is waiting */
    current: SpiralRoomEvent<K> | undefined;
    /** Those behind it, in the order of their turns */
    waiting: SpiralRoomEvent<K>[];

    /** End the current one's turn now */
    skip(): void;

    /** Drop the current one and every one that waits */
    clear(): void;
}


/**
 * Hook for events of the rooms of the SpiralRoomProvider above one at a time, each for a while, e.g. for an alert box
 *
 * @param names The names of the events that wait their turn
 * @param options How long a turn is, and optionally which events may wait and in what order
 * @returns The event whose turn it is, those behind it, and what ends a turn or empties the queue
 */
export function useEventQueue<K extends SpiralClientEvent>(names: readonly K[], { duration, filter, compare }: EventQueueOptions<K>): EventQueue<K> {

    // Grab the rooms defined in this context
    const rooms = useSpiralRooms();

    // The first is the current one, the rest are waiting
    const [queue, setQueue] = useState<SpiralRoomEvent<K>[]>([]);

    // Only of the rooms we are given now: an event kept from a room named before is not one of theirs
    const isOurs = ({ room }: SpiralRoomEvent<K>): boolean => rooms.includes(room);

    // Put each event that may wait behind the current one, in its place among the waiting
    useRoomEvent(
        names,
        (event, room) => {
            const queued = {
                room,
                event,
            };

            if (filter && !filter(queued)) {
                return;
            }

            setQueue((kept) => {
                const [first, ...behind] = kept.filter(isOurs);
                const arrived = [...behind, queued];

                return first ? [first, ...(compare ? arrived.sort(compare) : arrived)] : arrived;
            });
        },
    );

    const [current, ...waiting] = queue.filter(isOurs);
    const skip = (): void => setQueue((kept) => kept.filter((queued) => queued !== current));

    // End the current one's turn when its time is up
    useEffect(
        () => {
            if (!current) {
                return undefined;
            }

            const turn = setTimeout(
                skip,
                duration,
            );

            return () => clearTimeout(turn);
        },
        [current, duration],
    );

    return {
        current,
        waiting,
        skip,
        clear: () => setQueue([]),
    };

}
