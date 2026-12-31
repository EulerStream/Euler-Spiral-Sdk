import type {EventEmitter} from "eventemitter3";
import {createStore} from "zustand/vanilla";
import {
    ClientCloseCode,
    ConnectionMode,
    SpiralClientEvent,
    SpiralError,
    SpiralErrorCode,
    SpiralWsClient,
    SubscribeCommandResponseCode,
    type Platform,
    type SpiralEvent,
    type SpiralEvents,
    type SubscribeOptions,
    type SubscribeResult,
    type TikTokMessages,
    type WsTransportOptions,
} from "@eulerstream/euler-spiral-sdk/browser";
import {MissingTokenError, SubscribeRefusedError} from "./errors";


/** A token, or what is called for one each time the connection is about to open */
export type SpiralJwtKey =
    | string
    | (() => string | Promise<string>);

export interface SpiralConnectionAuth {
    jwtKey: SpiralJwtKey;
}

export interface SpiralConnectionSettings {
    auth: SpiralConnectionAuth;
}

export interface SpiralConnectionOptions extends WsTransportOptions {
    /** How long a room with no subscriber is kept, so that one subscribed to again at once is never left */
    leaveDelayMs?: number;
    /** What each failure is told to: a connection that closed or never opened, a subscribe that was refused or got no answer. It is logged to the console when this is left out */
    onError?: (error: SpiralError) => void;
}

/** The event of a name. Of several names, it is one of theirs, and its type says which */
export type SpiralNamedEvent<K extends SpiralClientEvent> = {
    [N in K]: SpiralEvent<N, (SpiralEvents & TikTokMessages)[N]>;
}[K];

export type SpiralEventListener<K extends SpiralClientEvent> = (event: SpiralNamedEvent<K>) => void;

// The values of a WebSocket's own readyState. It has a fourth, CLOSING, which a connection is never told of
export enum ConnectionStatus {
    CONNECTING = 0,
    OPEN = 1,
    CLOSED = 3,
}

/** How a room's subscribe went: the gateway's answer, or why none came */
export interface SubscriptionState {
    result: SubscribeResult | undefined;
    error: SpiralError | undefined;
}

export interface SpiralConnectionState {
    status: ConnectionStatus;
    /** By platform and then channel. A room the gateway has not answered for yet has none */
    subscriptions: Partial<Record<Platform, Record<string, SubscriptionState>>>;
    /** By platform and then channel: each room as it stood when it was joined. A room that has not sent it yet has none */
    roomInfo: Partial<Record<Platform, Record<string, SpiralNamedEvent<SpiralClientEvent.GLOBAL_ROOM_INFO>>>>;
}

interface SpiralConnectionRoomSubscription {
    platform: Platform;
    channel: string;
    options: SubscribeOptions[Platform] | undefined;
    subscribers: number;
    leaving: ReturnType<typeof setTimeout> | undefined;
}


const DEFAULT_LEAVE_DELAY_MS = 1_000;
// What the gateway may answer a subscribe with that is not a refusal
const ANSWERS: ReadonlySet<SubscribeCommandResponseCode> = new Set(
    [
        SubscribeCommandResponseCode.SUBSCRIBE_RESPONSE_CODE_SUBSCRIBED,
        SubscribeCommandResponseCode.SUBSCRIBE_RESPONSE_CODE_OFFLINE,
    ],
);


/**
 * One multiplexed connection that follows its subscriptions: it opens with the first room, a room with several
 * subscribers is joined once, and it closes when the last room is left.
 */
export class SpiralConnection {

    public readonly store = createStore<SpiralConnectionState>()(() => (
        {
            status: ConnectionStatus.CLOSED,
            subscriptions: {},
            roomInfo: {},
        }
    ));

    private readonly rooms = new Map<string, SpiralConnectionRoomSubscription>();
    private readonly listeners = new Map<string, Set<EventEmitter.ListenerFn>>();
    private readonly leaveDelayMs: number;
    private readonly onError: (error: SpiralError) => void;
    private opened: SpiralWsClient | undefined;

    constructor(private readonly settings: SpiralConnectionSettings, private readonly options: SpiralConnectionOptions = {}) {
        this.leaveDelayMs = options.leaveDelayMs ?? DEFAULT_LEAVE_DELAY_MS;
        this.onError = options.onError ?? ((error) => console.error(error));
    }

    /** The client of the connection that is open or opening, for commands of the caller's own. It is a new one each time the connection opens, and there is none while it is closed */
    public get client(): SpiralWsClient | undefined {
        return this.opened;
    }

    /**
     * Subscribe to a room. Its first subscriber joins it, opening the connection when that is closed, and the room's
     * options are that subscriber's. How it went is in the store.
     *
     * @param platform The platform it is on
     * @param channel The creator's username, or what the platform names the room by
     * @param options That platform's options
     * @returns What ends this subscription. The room is left once it has no subscriber
     */
    public subscribe<P extends Platform>(platform: P, channel: string, options?: SubscribeOptions[P]): () => void {

        const key = `${platform}:${channel}`;
        const joined = this.rooms.get(key);
        const room = joined ?? {
            platform,
            channel,
            options,
            subscribers: 0,
            leaving: undefined,
        };

        if (!joined) {
            this.rooms.set(
                key,
                room,
            );

            if (this.opened?.connected) {
                void this.join(
                    key,
                    room,
                );
            } else {
                void this.connect();
            }
        }

        clearTimeout(room.leaving);
        room.subscribers += 1;
        let subscribed = true;

        return () => {

            if (!subscribed) {
                return;
            }

            subscribed = false;
            room.subscribers -= 1;

            if (room.subscribers === 0) {
                room.leaving = setTimeout(
                    () => this.leave(
                        key,
                        room,
                    ),
                    this.leaveDelayMs,
                );
            }

        };

    }

    /**
     * Listen to an event of every room, however many times the connection opens and closes meanwhile
     *
     * @param names The event's name, e.g. SpiralClientEvent.GLOBAL_MESSAGE_SENT, or several names
     * @param listener What is called with each one
     * @returns What takes the listener off again
     */
    public on<K extends SpiralClientEvent>(names: K | readonly K[], listener: SpiralEventListener<K>): () => void {

        // One name or several, as a list
        const listened = new Array<K>().concat(names);
        // A client's own types cannot follow a listener while its event's name is a parameter, so it is put on as on a plain emitter
        const emitter: EventEmitter | undefined = this.opened;

        for (const name of listened) {
            const listeners = this.listeners.get(name) ?? new Set();

            this.listeners.set(
                name,
                listeners.add(listener),
            );
            emitter?.on(
                name,
                listener,
            );
        }

        return () => {
            const current: EventEmitter | undefined = this.opened;

            for (const name of listened) {
                this.listeners.get(name)?.delete(listener);
                current?.off(
                    name,
                    listener,
                );
            }
        };

    }

    /** Opens the connection with a token of its own, which joins every room: see listen */
    private async connect(): Promise<void> {

        if (this.store.getState().status !== ConnectionStatus.CLOSED) {
            return;
        }

        this.store.setState(
            {
                status: ConnectionStatus.CONNECTING,
                subscriptions: {},
                roomInfo: {},
            },
        );

        try {
            const { jwtKey } = this.settings.auth;
            const token = typeof jwtKey === "string" ? jwtKey : await jwtKey();

            if (!token) {
                throw new MissingTokenError();
            }

            // Every room may have been left while the token was asked for
            if (this.rooms.size === 0) {
                this.store.setState(
                    {
                        status: ConnectionStatus.CLOSED,
                    },
                );
                return;
            }

            const client = new SpiralWsClient(
                {
                    auth: {
                        jwtKey: token,
                    },
                    mode: ConnectionMode.MULTIPLEXED,
                },
                this.options,
            );

            this.opened = client;
            this.listen(client);
            // A connection that fails before it opens emits no close
            await client.connect();
        } catch (error) {
            this.fail(error instanceof SpiralError ? error : new MissingTokenError(error));
        }

    }

    /** Puts on a new client what the connection does with its events, and every listener the connection was given */
    private listen(client: SpiralWsClient): void {

        client.on(
            "open",
            () => {
                this.store.setState(
                    {
                        status: ConnectionStatus.OPEN,
                    },
                );
                this.rooms.forEach((room, key) => void this.join(
                    key,
                    room,
                ));
            },
        );
        client.on(
            "close",
            (code) => {
                // A client the connection has moved on from says nothing of the one it has now
                if (this.opened === client) {
                    this.fail(new SpiralError(
                        SpiralErrorCode.SPIRAL_ERROR_CODE_CLOSED,
                        `Connection closed with code ${code} ${ClientCloseCode[code] ?? ""}`.trimEnd(),
                        {
                            closeCode: code,
                        },
                    ));
                }
            },
        );
        // A room sends its info once, when it is joined: it is kept here for a component that mounts after that
        client.on(
            SpiralClientEvent.GLOBAL_ROOM_INFO,
            (event) => {
                const platform = event.context.platformContext?.platform;

                if (!platform) {
                    return;
                }

                this.store.setState((state) => (
                    {
                        roomInfo: {
                            ...state.roomInfo,
                            [platform]: {
                                ...state.roomInfo[platform],
                                [event.context.channel]: event,
                            },
                        },
                    }
                ));
            },
        );

        const emitter: EventEmitter = client;

        this.listeners.forEach((listeners, name) => listeners.forEach((listener) => emitter.on(
            name,
            listener,
        )));

    }

    private async join(key: string, room: SpiralConnectionRoomSubscription): Promise<void> {

        const client = this.opened;

        if (!client) {
            return;
        }

        let subscription: SubscriptionState;

        try {
            const result = await client.subscribe(
                room.platform,
                room.channel,
                room.options,
            );

            subscription = ANSWERS.has(result.code) ? {
                result,
                error: undefined,
            } : {
                result: undefined,
                error: new SubscribeRefusedError(
                    room.platform,
                    room.channel,
                    result,
                ),
            };
        } catch (error) {
            subscription = {
                result: undefined,
                error: error as SpiralError,
            };
        }

        // The room may have been left while the gateway answered
        if (this.rooms.get(key) !== room) {
            return;
        }

        // A connection that closed has told of it once already, for all of its rooms
        if (subscription.error && client.connected) {
            this.onError(subscription.error);
        }

        this.store.setState((state) => (
            {
                subscriptions: {
                    ...state.subscriptions,
                    [room.platform]: {
                        ...state.subscriptions[room.platform],
                        [room.channel]: subscription,
                    },
                },
            }
        ));

    }

    private leave(key: string, room: SpiralConnectionRoomSubscription): void {

        this.rooms.delete(key);
        this.store.setState((state) => {
            const { [room.channel]: _left, ...channels } = state.subscriptions[room.platform] ?? {};
            const { [room.channel]: _info, ...roomInfo } = state.roomInfo[room.platform] ?? {};

            return {
                subscriptions: {
                    ...state.subscriptions,
                    [room.platform]: channels,
                },
                roomInfo: {
                    ...state.roomInfo,
                    [room.platform]: roomInfo,
                },
            };
        });

        if (this.rooms.size === 0) {
            // The gateway closes a connection that holds no room. Closing it here first also ends one still opening
            this.opened?.close();
            return;
        }

        if (this.opened?.connected) {
            // A failure needs nothing done: a connection that closed has left every room
            this.opened.unsubscribe(
                room.platform,
                room.channel,
            ).catch(() => undefined);
        }

    }

    /** The connection closed, or never opened: every room is told why it has no answer */
    private fail(error: SpiralError): void {

        this.opened = undefined;

        // With no room left, the close is this connection's own, made when its last room was left: nothing failed
        if (this.rooms.size > 0) {
            this.onError(error);
        }

        const subscriptions: SpiralConnectionState["subscriptions"] = {};

        for (const { platform, channel } of this.rooms.values()) {
            subscriptions[platform] = {
                ...subscriptions[platform],
                [channel]: {
                    result: undefined,
                    error,
                },
            };
        }

        this.store.setState(
            {
                status: ConnectionStatus.CLOSED,
                subscriptions,
            },
        );

    }

}
