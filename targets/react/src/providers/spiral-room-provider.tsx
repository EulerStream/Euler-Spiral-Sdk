import {createContext, useContext, useEffect, useMemo, type ReactNode} from "react";
import type {StateStorage} from "zustand/middleware";
import type {Platform, SubscribeOptions} from "@eulerstream/euler-spiral-sdk/browser";
import {MissingProviderError} from "../core/errors";
import {useSpiral} from "./spiral-provider";


interface PlatformRoom<P extends Platform> {
    platform: P;
    channel: string;
    options?: SubscribeOptions[P];
}

/** A room to subscribe to. Its options are those of its platform */
export type SpiralRoom = {
    [P in Platform]: PlatformRoom<P>;
}[Platform];

export interface SpiralPersistOptions {
    /** Where the state of the provider's rooms is kept. The page's session storage when this is left out */
    storage?: StateStorage;
    /** How long what is kept is good for, in milliseconds. An hour when this is left out */
    ttlMs?: number;
}

/** Where the hooks keep the state of a provider's rooms, and for how long */
export interface SpiralRoomPersistence {
    storage: StateStorage;
    ttlMs: number;
}

interface RoomProviderProps {
    /** Keeps the state of the hooks below across a reload of the page. False keeps nothing */
    persist?: SpiralPersistOptions | false;
    children?: ReactNode;
}

interface OneRoomProps extends RoomProviderProps {
    room: SpiralRoom;
    rooms?: never;
}

interface ManyRoomsProps extends RoomProviderProps {
    rooms: SpiralRoom[];
    room?: never;
}

export type SpiralRoomProviderProps =
    | OneRoomProps
    | ManyRoomsProps;

interface SpiralRoomContextValue {
    rooms: SpiralRoom[];
    persistence: SpiralRoomPersistence | undefined;
}


const DEFAULT_TTL_MS = 3_600_000;

const SpiralRoomContext = createContext<SpiralRoomContextValue | undefined>(undefined);


/** What a room is told apart by */
export function buildRoomKey({ platform, channel }: SpiralRoom): string {
    return `${platform}:${channel}`;
}

export function SpiralRoomProvider(props: SpiralRoomProviderProps) {

    const connection = useSpiral();
    const listed = props.rooms === undefined ? [props.room] : props.rooms;
    const names = listed.map(buildRoomKey).join();
    // A list written inline is a new one on every render: it is the same rooms for as long as their names are
    const rooms = useMemo(
        () => listed,
        [names],
    );
    const storage = props.persist === false ? undefined : props.persist?.storage ?? globalThis.sessionStorage;
    const ttlMs = (props.persist || undefined)?.ttlMs ?? DEFAULT_TTL_MS;
    const value = useMemo(
        () => (
            {
                rooms,
                persistence: storage && {
                    storage,
                    ttlMs,
                },
            }
        ),
        [rooms, storage, ttlMs],
    );

    useEffect(
        () => {
            const subscriptions = rooms.map((room) => connection.subscribe(
                room.platform,
                room.channel,
                room.options,
            ));

            return () => subscriptions.forEach((unsubscribe) => unsubscribe());
        },
        [connection, rooms],
    );

    return (
        <SpiralRoomContext.Provider value={value}>
            {props.children}
        </SpiralRoomContext.Provider>
    );

}

function useSpiralRoomContext(): SpiralRoomContextValue {

    const value = useContext(SpiralRoomContext);

    if (!value) {
        throw new MissingProviderError("SpiralRoomProvider");
    }

    return value;

}

export function useSpiralRooms(): SpiralRoom[] {

    const { rooms } = useSpiralRoomContext();

    return rooms;

}

export function useSpiralRoomPersistence(): SpiralRoomPersistence | undefined {

    const { persistence } = useSpiralRoomContext();

    return persistence;

}
