import type {SubscriptionState} from "../core/connection";
import {type SpiralRoom, useSpiralRooms} from "../providers/spiral-room-provider";
import {useConnectionStore} from "./use-connection-store";


export interface RoomSubscription {
    room: SpiralRoom;
    subscription: SubscriptionState | undefined;
}


/**
 * How the subscription to each room of the SpiralRoomProvider above went
 *
 * @returns One for each room, in the provider's order
 */
export function useRoomSubscriptions(): RoomSubscription[] {

    // Grab the rooms defined in this context
    const rooms = useSpiralRooms();

    // Re-render on changes to the subscriptions alone
    const subscriptions = useConnectionStore((state) => state.subscriptions);

    // Pair each room we are given with how its subscribe went
    return rooms.map((room) => (
        {
            room,
            subscription: subscriptions[room.platform]?.[room.channel],
        }
    ));

}
