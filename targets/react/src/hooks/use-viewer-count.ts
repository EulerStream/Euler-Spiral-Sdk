import {SpiralClientEvent} from "@eulerstream/euler-spiral-sdk/browser";
import {useRoomEvent} from "./use-room-event";
import {useRoomState} from "./use-room-state";


/**
 * How many are watching the rooms of the SpiralRoomProvider above now
 *
 * @returns The rooms' counts added up: for each, the one it was joined with and then each one its platform sends. Undefined until one room's is known
 */
export function useViewerCount(): number | undefined {

    // One count for each room
    const [counts, update] = useRoomState<number>("viewer-count");

    // A room says its count when it is joined, where its platform has one then
    useRoomEvent(
        SpiralClientEvent.GLOBAL_ROOM_INFO,
        ({ payload }, room) => {
            const { viewerCount } = payload;

            if (viewerCount !== undefined) {
                update(
                    room,
                    () => viewerCount,
                );
            }
        },
    );

    // And each time it changes after
    useRoomEvent(
        SpiralClientEvent.GLOBAL_VIEWER_COUNT,
        ({ payload }, room) => update(
            room,
            () => payload.viewerCount,
        ),
    );

    // Add up the rooms that have said theirs
    return counts.size > 0 ? [...counts.values()].reduce((total, count) => total + count) : undefined;

}
