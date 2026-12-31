import type {GlobalRoomInfoEvent} from "@eulerstream/euler-spiral-sdk/browser";
import {type SpiralRoom, useSpiralRooms} from "../providers/spiral-room-provider";
import {useConnectionStore} from "./use-connection-store";


export interface RoomInfo {
    room: SpiralRoom;
    info: GlobalRoomInfoEvent | undefined;
}


/**
 * Hook for each room of the SpiralRoomProvider above as it stood when it was joined: its broadcaster, title, cover and start
 *
 * @returns One for each room, in the provider's order. Its info is undefined until the room has sent it
 */
export function useRoomInfo(): RoomInfo[] {

    // Grab the rooms defined in this context
    const rooms = useSpiralRooms();

    // Re-render on changes to the rooms' info alone
    const roomInfo = useConnectionStore((state) => state.roomInfo);

    // Pair each room we are given with its info
    return rooms.map((room) => (
        {
            room,
            info: roomInfo[room.platform]?.[room.channel]?.payload,
        }
    ));

}
