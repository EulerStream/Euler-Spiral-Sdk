import {SpiralClientEvent} from "@eulerstream/euler-spiral-sdk/browser";
import type {SpiralRoom} from "../providers/spiral-room-provider";
import {useRoomEvent} from "./use-room-event";
import {useRoomState} from "./use-room-state";


export enum CounterMetric {
    LIKES = "likes",
    FOLLOWS = "follows",
    SHARES = "shares",
}

export interface Counter {
    /** How many since the component began counting */
    count: number;
    /** The platform's own running total, where it says one: a stream's likes, a broadcaster's followers */
    total: number | undefined;
}


/**
 * Hook for a count over the rooms of the SpiralRoomProvider above
 *
 * @param metric What is counted
 * @returns The rooms' counts added up, and their totals added up where a platform says one
 */
export function useCounter(metric: CounterMetric): Counter {

    // One counter for each room, under the metric's name so that changing the metric does not mix two of them
    const [counters, update] = useRoomState<Counter>(`counter:${metric}`);

    // Add what an event says to its room's counter, when it is of the metric asked for
    const add = (counted: CounterMetric, room: SpiralRoom, count: number, total: number | undefined): void => {
        if (counted === metric) {
            update(
                room,
                (counter) => (
                    {
                        count: (counter?.count ?? 0) + count,
                        total: total ?? counter?.total,
                    }
                ),
            );
        }
    };

    useRoomEvent(
        SpiralClientEvent.GLOBAL_REACTION,
        ({ payload }, room) => add(
            CounterMetric.LIKES,
            room,
            payload.count ?? 0,
            payload.totalCount === undefined ? undefined : Number(payload.totalCount),
        ),
    );
    useRoomEvent(
        SpiralClientEvent.GLOBAL_USER_FOLLOWED,
        ({ payload }, room) => add(
            CounterMetric.FOLLOWS,
            room,
            1,
            payload.followerCount,
        ),
    );
    useRoomEvent(
        SpiralClientEvent.GLOBAL_STREAM_SHARED,
        ({ payload }, room) => add(
            CounterMetric.SHARES,
            room,
            1,
            payload.shareCount,
        ),
    );

    // Add up the rooms that have counted any
    const counted = [...counters.values()];
    const totals = counted.map(({ total }) => total).filter((total) => total !== undefined);

    return {
        count: counted.reduce(
            (sum, { count }) => sum + count,
            0,
        ),
        total: totals.length > 0 ? totals.reduce((sum, total) => sum + total) : undefined,
    };

}
