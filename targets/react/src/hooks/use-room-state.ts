import {useEffect, useRef, useState} from "react";
import {buildRoomKey, useSpiralRoomPersistence, useSpiralRooms, type SpiralRoom} from "../providers/spiral-room-provider";
import {useConnectionStore} from "./use-connection-store";


export type RoomStateUpdate<S> = (room: SpiralRoom, change: (state: S | undefined) => S) => void;

interface SavedRoomState<S> {
    /** The broadcast of its room that the state is of, where the platform names one */
    broadcast: string | undefined;
    expiresAt: number;
    state: S;
}


const SAVE_EVERY_MS = 1_000;


/**
 * State a hook keeps for each room of the SpiralRoomProvider above. It is saved where the provider says, so that it is
 * there again after a reload of the page: for as long as the provider says, and while the room is on the same broadcast
 *
 * @param name What the state is of, e.g. chat. It is saved under this name
 * @returns The state of each room that has one, and what changes a room's
 */
export function useRoomState<S>(name: string): [ReadonlyMap<SpiralRoom, S>, RoomStateUpdate<S>] {

    // Grab the rooms defined in this context, and where their state is saved
    const rooms = useSpiralRooms();
    const persistence = useSpiralRoomPersistence();

    // A room's info says which broadcast it is on, which says whether what was saved is still of it
    const roomInfo = useConnectionStore((state) => state.roomInfo);

    // By the key a room's state is saved under. A room that has none has not changed since the component mounted
    const [states, setStates] = useState<Record<string, S>>({});
    const saved = useRef(states);

    const buildKey = (room: SpiralRoom): string => `spiral:${name}:${buildRoomKey(room)}`;
    const findBroadcast = (room: SpiralRoom): string | undefined => roomInfo[room.platform]?.[room.channel]?.context.platformContext?.platformRoomId;

    const save = (): void => {

        if (!persistence || states === saved.current) {
            return;
        }

        saved.current = states;

        for (const room of rooms) {
            const key = buildKey(room);

            if (key in states) {
                const entry: SavedRoomState<S> = {
                    broadcast: findBroadcast(room),
                    expiresAt: Date.now() + persistence.ttlMs,
                    state: states[key],
                };

                // A storage that is full or gone must not break the page
                void Promise.resolve().then(() => persistence.storage.setItem(
                    key,
                    JSON.stringify(entry),
                )).catch(() => undefined);
            }
        }

    };
    const latestSave = useRef(save);

    useEffect(() => {
        latestSave.current = save;
    });

    // Save at most once a second, and once more when the component goes
    useEffect(
        () => {
            const timer = setInterval(
                () => latestSave.current(),
                SAVE_EVERY_MS,
            );

            return () => {
                clearInterval(timer);
                latestSave.current();
            };
        },
        [],
    );

    // Take up what was saved for each room, once its info has said which broadcast it is on
    useEffect(
        () => {
            if (!persistence) {
                return undefined;
            }

            let mounted = true;

            for (const room of rooms.filter((joined) => roomInfo[joined.platform]?.[joined.channel])) {
                const key = buildKey(room);

                void Promise.resolve(persistence.storage.getItem(key)).then((kept) => {
                    // What is saved under the name is what this hook saved under it
                    const entry: SavedRoomState<S> | undefined = kept ? JSON.parse(kept) : undefined;

                    if (!entry) {
                        return;
                    }

                    if (entry.expiresAt <= Date.now() || entry.broadcast !== findBroadcast(room)) {
                        return persistence.storage.removeItem(key);
                    }

                    if (mounted) {
                        // A room that has changed already keeps what it has
                        setStates((known) => (
                            key in known ? known : {
                                ...known,
                                [key]: entry.state,
                            }
                        ));
                    }

                    return undefined;
                }).catch(() => undefined);
            }

            return () => {
                mounted = false;
            };
        },
        [rooms, roomInfo, persistence, name],
    );

    const update: RoomStateUpdate<S> = (room, change) => setStates((known) => {
        const key = buildKey(room);

        return {
            ...known,
            [key]: change(known[key]),
        };
    });

    // Only of the rooms we are given now, and under the name asked for now
    const held = new Map<SpiralRoom, S>();

    for (const room of rooms) {
        const key = buildKey(room);

        if (key in states) {
            held.set(
                room,
                states[key],
            );
        }
    }

    return [held, update];

}
