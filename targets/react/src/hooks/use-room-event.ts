import {SpiralClientEvent} from "@eulerstream/euler-spiral-sdk/browser";
import {type SpiralRoom, useSpiralRooms} from "../providers/spiral-room-provider";
import type {SpiralNamedEvent} from "../core/connection";
import {useSpiralEvent} from "./use-spiral-event";


export type SpiralRoomEventListener<K extends SpiralClientEvent> = (event: SpiralNamedEvent<K>, room: SpiralRoom) => void;

/** An event, with the room of a SpiralRoomProvider that it came from */
export interface SpiralRoomEvent<K extends SpiralClientEvent> {
    room: SpiralRoom;
    event: SpiralNamedEvent<K>;
}


/** Which of two events the gateway sent first, read as Array.sort reads it */
export function compareRoomEvents<K extends SpiralClientEvent>(first: SpiralRoomEvent<K>, second: SpiralRoomEvent<K>): number {
    return Number(first.event.context.serverContext?.serverTsMs ?? 0) - Number(second.event.context.serverContext?.serverTsMs ?? 0);
}


/**
 * Listen to an event of the rooms of the SpiralRoomProvider above
 *
 * @param names The event's name, e.g. SpiralClientEvent.GLOBAL_MESSAGE_SENT, or several names
 * @param listener What is called with each one, and with the room of the provider's that it came from
 */
export function useRoomEvent<K extends SpiralClientEvent>(names: K | readonly K[], listener: SpiralRoomEventListener<K>): void {

    const rooms = useSpiralRooms();

    useSpiralEvent(
        names,
        (event) => {
            const room = rooms.find(
                (
                    {
                        platform,
                        channel,
                    },
                ) => event.context.platformContext?.platform === platform && event.context.channel === channel,
            );

            if (room) {
                listener(
                    event,
                    room,
                );
            }
        },
    );

}

