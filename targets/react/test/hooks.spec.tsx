import {StrictMode} from "react";
import {act, cleanup, render, screen, waitFor} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";
import {
    ClientCloseCode,
    ConnectionStatus,
    CounterMetric,
    Platform,
    SpiralClientEvent,
    SpiralConnection,
    SpiralErrorCode,
    SpiralProvider,
    SpiralRoomProvider,
    SubscribeCommandResponseCode,
    MissingTokenError,
    SubscribeRefusedError,
    useChat,
    useConnectionStatus,
    useCounter,
    useEventQueue,
    useLatestEvent,
    useRoomEvent,
    useRoomInfo,
    useSpiralEvent,
    useRoomSubscriptions,
    useViewerCount,
    type SpiralError,
    type SpiralJwtKey,
    type SpiralRoom,
    type SpiralRoomProviderProps,
} from "../src";


interface SentCommand {
    type: string;
    payload: {
        channel?: string;
        context: object;
    };
}


const SUBSCRIBED = SubscribeCommandResponseCode.SUBSCRIBE_RESPONSE_CODE_SUBSCRIBED;
const NO_PERMISSION = SubscribeCommandResponseCode.SUBSCRIBE_RESPONSE_CODE_NO_PERMISSION;
const SOME_ROOM: SpiralRoom = {
    platform: Platform.PLATFORM_TWITCH,
    channel: "somechannel",
};
const OTHER_ROOM: SpiralRoom = {
    platform: Platform.PLATFORM_TWITCH,
    channel: "otherchannel",
};


/** The gateway's end of the connection, in place of a socket: it opens, and answers each command */
class GatewaySocket {

    public static last: GatewaySocket | undefined;
    public static opened = 0;
    /** The channels a subscribe to is refused */
    public static readonly refused = new Set<string>();

    public readonly commands: SentCommand[] = [];
    public binaryType = "";
    public readyState: number = WebSocket.CONNECTING;
    public onopen: (() => void) | null = null;
    public onmessage: ((event: {data: string}) => void) | null = null;
    public onclose: ((event: {code: number; reason: string}) => void) | null = null;
    public onerror: ((event: unknown) => void) | null = null;

    constructor(public readonly url: string) {
        GatewaySocket.last = this;
        GatewaySocket.opened += 1;
        queueMicrotask(() => {
            this.readyState = WebSocket.OPEN;
            this.onopen?.();
        });
    }

    public send(data: string): void {

        const command = JSON.parse(data) as SentCommand;
        this.commands.push(command);

        queueMicrotask(() => this.push(
            SpiralClientEvent.GLOBAL_COMMAND,
            {
                context: command.payload.context,
                type: command.type.replace(
                    /Command$/,
                    "Result",
                ),
                payload: command.type === "SubscribeCommand" ? {
                    code: GatewaySocket.refused.has(command.payload.channel ?? "") ? NO_PERMISSION : SUBSCRIBED,
                } : {},
            },
        ));

    }

    public push(type: string, payload: object, channel: string = SOME_ROOM.channel, platformEventId?: string, platformRoomId?: string): void {
        this.onmessage?.(
            {
                data: JSON.stringify(
                    {
                        type,
                        context: {
                            channel,
                            platformContext: {
                                platform: Platform.PLATFORM_TWITCH,
                                platformEventId,
                                platformRoomId,
                            },
                        },
                        payload,
                    },
                ),
            },
        );
    }

    public close(code: number = ClientCloseCode.CLIENT_CLOSE_CODE_NORMAL, reason: string = ""): void {
        this.readyState = WebSocket.CLOSED;
        this.onclose?.(
            {
                code,
                reason,
            },
        );
    }

}


function connect(onError: (error: SpiralError) => void = () => undefined): SpiralConnection {
    return new SpiralConnection(
        {
            auth: {
                jwtKey: "jwt",
            },
        },
        {
            WebSocket: GatewaySocket,
            leaveDelayMs: 0,
            onError,
        },
    );
}

function sent(): string[] {
    return GatewaySocket.last?.commands.map(({ type, payload }) => `${type} ${payload.channel}`) ?? [];
}

function Status() {

    const status = useConnectionStatus();
    const subscriptions = useRoomSubscriptions();
    const answers = subscriptions.map(({ subscription }) => subscription?.result?.code ?? subscription?.error?.code);

    return <p>{`${status} ${answers.join()}`}</p>;

}

afterEach(() => {
    cleanup();
    GatewaySocket.last = undefined;
    GatewaySocket.opened = 0;
    GatewaySocket.refused.clear();
    vi.restoreAllMocks();
    sessionStorage.clear();
});

describe("a SpiralRoomProvider", () => {
    it("joins a room once however many providers name it", async () => {
        render(
            <SpiralProvider connection={connect()}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Status/>
                </SpiralRoomProvider>
                <SpiralRoomProvider rooms={[SOME_ROOM]}>
                    <Status/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );

        await waitFor(() => expect(screen.getAllByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`)).toHaveLength(2));
        expect(sent()).toEqual(["SubscribeCommand somechannel"]);
    });

    it("keeps its rooms and the connection through a strict mode remount", async () => {
        render(
            <StrictMode>
                <SpiralProvider connection={connect()}>
                    <SpiralRoomProvider room={SOME_ROOM}>
                        <Status/>
                    </SpiralRoomProvider>
                </SpiralProvider>
            </StrictMode>,
        );

        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);
        await new Promise((resolve) => setTimeout(resolve));
        expect(sent()).toEqual(["SubscribeCommand somechannel"]);
        expect(GatewaySocket.opened).toBe(1);
    });

    it("leaves its rooms when it unmounts, and the connection closes with the last room", async () => {
        const connection = connect();
        const { rerender } = render(
            <SpiralProvider connection={connection}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Status/>
                </SpiralRoomProvider>
                <SpiralRoomProvider room={OTHER_ROOM}>
                    <Status/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await waitFor(() => expect(screen.getAllByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`)).toHaveLength(2));

        rerender(
            <SpiralProvider connection={connection}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Status/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await waitFor(() => expect(sent()).toContain("UnsubscribeCommand otherchannel"));
        expect(GatewaySocket.last?.readyState).toBe(WebSocket.OPEN);

        rerender(<SpiralProvider connection={connection}/>);
        await waitFor(() => expect(GatewaySocket.last?.readyState).toBe(WebSocket.CLOSED));
        expect(connection.store.getState()).toMatchObject(
            {
                status: ConnectionStatus.CLOSED,
                subscriptions: {},
            },
        );
    });

    it("says why a room has no answer once the gateway closes the connection", async () => {
        render(
            <SpiralProvider connection={connect()}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Status/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);

        act(() => GatewaySocket.last?.close(ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH));

        await screen.findByText(`${ConnectionStatus.CLOSED} ${SpiralErrorCode.SPIRAL_ERROR_CODE_CLOSED}`);
    });
});

describe("the event hooks", () => {
    it("hand useRoomEvent its provider's rooms' events with the room each came from, and useSpiralEvent every room's", async () => {
        const ofTheRoom = vi.fn();
        const ofEveryRoom = vi.fn();

        function Chat() {

            useRoomEvent(
                SpiralClientEvent.GLOBAL_MESSAGE_SENT,
                ({ payload }, room) => ofTheRoom(
                    payload.text,
                    room,
                ),
            );
            useSpiralEvent(
                SpiralClientEvent.GLOBAL_MESSAGE_SENT,
                ({ payload }) => ofEveryRoom(payload.text),
            );

            return <Status/>;

        }

        render(
            <SpiralProvider connection={connect()}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Chat/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);

        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_MESSAGE_SENT,
            {
                text: "hello",
            },
        ));
        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_MESSAGE_SENT,
            {
                text: "elsewhere",
            },
            OTHER_ROOM.channel,
        ));

        expect(ofTheRoom).toHaveBeenCalledExactlyOnceWith(
            "hello",
            SOME_ROOM,
        );
        expect(ofEveryRoom.mock.calls).toEqual([["hello"], ["elsewhere"]]);
    });
});

describe("useViewerCount", () => {
    it("adds up its provider's rooms, each from what it was joined with and then from each count after", async () => {
        function Viewers() {

            const viewerCount = useViewerCount();

            return <p>{`viewers: ${viewerCount}`}</p>;

        }

        render(
            <SpiralProvider connection={connect()}>
                <SpiralRoomProvider rooms={[SOME_ROOM, OTHER_ROOM]}>
                    <Viewers/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await waitFor(() => expect(sent()).toEqual(["SubscribeCommand somechannel", "SubscribeCommand otherchannel"]));
        screen.getByText("viewers: undefined");

        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_ROOM_INFO,
            {
                viewerCount: 10,
            },
        ));
        screen.getByText("viewers: 10");

        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_VIEWER_COUNT,
            {
                viewerCount: 5,
            },
            OTHER_ROOM.channel,
        ));
        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_VIEWER_COUNT,
            {
                viewerCount: 99,
            },
            "thirdchannel",
        ));
        screen.getByText("viewers: 15");
    });
});

describe("useRoomInfo", () => {
    it("says a room's info to a component that mounts after the room sent it", async () => {
        function Title() {

            const [{ info }] = useRoomInfo();

            return <p>{`title: ${info?.title}`}</p>;

        }

        const connection = connect();
        const { rerender } = render(
            <SpiralProvider connection={connection}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Status/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);
        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_ROOM_INFO,
            {
                title: "Hello",
            },
        ));

        rerender(
            <SpiralProvider connection={connection}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Title/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );

        screen.getByText("title: Hello");
    });
});

describe("useChat", () => {
    it("keeps the latest messages, without one that was deleted and those of a user who was banned", async () => {
        function Chat() {

            const messages = useChat(
                {
                    limit: 3,
                },
            );
            const texts = messages.map(({ event }) => event.payload.text);

            return <p>{`chat: ${texts.join()}`}</p>;

        }

        function say(text: string, messageId: string, userId: string): void {
            act(() => GatewaySocket.last?.push(
                SpiralClientEvent.GLOBAL_MESSAGE_SENT,
                {
                    text,
                    user: {
                        id: userId,
                    },
                },
                SOME_ROOM.channel,
                messageId,
            ));
        }

        render(
            <SpiralProvider connection={connect()}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Status/>
                    <Chat/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);

        say(
            "one",
            "1",
            "alice",
        );
        say(
            "two",
            "2",
            "bob",
        );
        say(
            "three",
            "3",
            "alice",
        );
        say(
            "four",
            "4",
            "carol",
        );
        screen.getByText("chat: two,three,four");

        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_MESSAGE_DELETED,
            {
                messageId: "4",
            },
        ));
        screen.getByText("chat: two,three");

        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_USER_BANNED,
            {
                user: {
                    id: "bob",
                },
            },
        ));
        screen.getByText("chat: three");
    });
});

describe("useCounter", () => {
    it("counts the events of its own metric, and says the platform's total where there is one", async () => {
        function Likes() {

            const { count, total } = useCounter(CounterMetric.LIKES);

            return <p>{`likes: ${count} of ${total}`}</p>;

        }

        render(
            <SpiralProvider connection={connect()}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Status/>
                    <Likes/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);
        screen.getByText("likes: 0 of undefined");

        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_REACTION,
            {
                count: 3,
                totalCount: "100",
            },
        ));
        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_REACTION,
            {
                count: 2,
                totalCount: "102",
            },
        ));
        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_USER_FOLLOWED,
            {
                followerCount: 9,
            },
        ));
        screen.getByText("likes: 5 of 102");
    });
});

describe("useLatestEvent", () => {
    it("says the last event of its type, in place of the one before", async () => {
        function LatestFollower() {

            const latest = useLatestEvent(SpiralClientEvent.GLOBAL_USER_FOLLOWED);

            return <p>{`latest follower: ${latest?.event.payload.user?.nickname} in ${latest?.room.channel}`}</p>;

        }

        render(
            <SpiralProvider connection={connect()}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Status/>
                    <LatestFollower/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);
        screen.getByText("latest follower: undefined in undefined");

        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_USER_FOLLOWED,
            {
                user: {
                    nickname: "Alice",
                },
            },
        ));
        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_USER_FOLLOWED,
            {
                user: {
                    nickname: "Bob",
                },
            },
        ));
        screen.getByText("latest follower: Bob in somechannel");
    });
});

describe("useEventQueue", () => {
    it("gives each event a turn, in the order its comparator says, without those its filter refuses", async () => {
        function Alert() {

            const { current } = useEventQueue(
                [SpiralClientEvent.GLOBAL_GIFT_SENT, SpiralClientEvent.GLOBAL_USER_FOLLOWED],
                {
                    duration: 50,
                    filter: ({ event }) => event.type !== SpiralClientEvent.GLOBAL_GIFT_SENT || event.payload.giftName !== "Rose",
                    compare: (first, second) => (second.event.payload.user?.nickname ?? "").localeCompare(first.event.payload.user?.nickname ?? ""),
                },
            );

            return <p>{`alert: ${current?.event.payload.user?.nickname}`}</p>;

        }

        function send(type: SpiralClientEvent, nickname: string, giftName?: string): void {
            act(() => GatewaySocket.last?.push(
                type,
                {
                    giftName,
                    user: {
                        nickname,
                    },
                },
            ));
        }

        render(
            <SpiralProvider connection={connect()}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Status/>
                    <Alert/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);
        screen.getByText("alert: undefined");

        send(
            SpiralClientEvent.GLOBAL_USER_FOLLOWED,
            "Alice",
        );
        send(
            SpiralClientEvent.GLOBAL_GIFT_SENT,
            "Bob",
            "Lion",
        );
        send(
            SpiralClientEvent.GLOBAL_GIFT_SENT,
            "Carol",
            "Lion",
        );
        send(
            SpiralClientEvent.GLOBAL_GIFT_SENT,
            "Dave",
            "Rose",
        );

        // The one whose turn it is keeps it; of those waiting, the comparator puts Carol before Bob; Dave's Rose was refused
        screen.getByText("alert: Alice");
        await screen.findByText("alert: Carol");
        await screen.findByText("alert: Bob");
        await screen.findByText("alert: undefined");
    });
});

describe("a failure", () => {
    it("of a subscribe the gateway refuses is an error of the room, told to onError once", async () => {
        const onError = vi.fn();
        GatewaySocket.refused.add(OTHER_ROOM.channel);

        render(
            <SpiralProvider connection={connect(onError)}>
                <SpiralRoomProvider rooms={[SOME_ROOM, OTHER_ROOM]}>
                    <Status/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );

        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED},${SpiralErrorCode.SPIRAL_ERROR_CODE_UNSPECIFIED}`);
        expect(onError).toHaveBeenCalledExactlyOnceWith(expect.any(SubscribeRefusedError));
        expect(onError.mock.calls[0][0]).toMatchObject(
            {
                channel: OTHER_ROOM.channel,
                result: {
                    code: NO_PERMISSION,
                },
            },
        );
    });

    it("of the connection is told once however many rooms it had, and its own close with the last room is not one", async () => {
        const onError = vi.fn();
        const { rerender } = render(
            <SpiralProvider connection={connect(onError)}>
                <SpiralRoomProvider rooms={[SOME_ROOM, OTHER_ROOM]}>
                    <Status/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED},${SUBSCRIBED}`);

        act(() => GatewaySocket.last?.close(ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH));
        await screen.findByText(`${ConnectionStatus.CLOSED} ${SpiralErrorCode.SPIRAL_ERROR_CODE_CLOSED},${SpiralErrorCode.SPIRAL_ERROR_CODE_CLOSED}`);
        expect(onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(
            {
                closeCode: ClientCloseCode.CLIENT_CLOSE_CODE_INVALID_AUTH,
                message: "Connection closed with code 4401 CLIENT_CLOSE_CODE_INVALID_AUTH",
            },
        ));

        const closing = vi.fn();
        rerender(
            <SpiralProvider connection={connect(closing)}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Status/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);
        const socket = GatewaySocket.last;

        rerender(<p>gone</p>);
        await waitFor(() => expect(socket?.readyState).toBe(WebSocket.CLOSED));
        expect(closing).not.toHaveBeenCalled();
    });

    it("is logged to the console when no onError is given", async () => {
        const logged = vi.spyOn(
            console,
            "error",
        ).mockImplementation(() => undefined);
        GatewaySocket.refused.add(SOME_ROOM.channel);
        const connection = new SpiralConnection(
            {
                auth: {
                    jwtKey: "jwt",
                },
            },
            {
                WebSocket: GatewaySocket,
                leaveDelayMs: 0,
            },
        );

        render(
            <SpiralProvider connection={connection}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Status/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );

        await waitFor(() => expect(logged).toHaveBeenCalledExactlyOnceWith(expect.any(SubscribeRefusedError)));
    });
});

describe("useEventQueue's controls", () => {
    it("end the current one's turn, and empty the queue, when they are called", async () => {
        function Alert() {

            const { current, waiting, skip, clear } = useEventQueue(
                [SpiralClientEvent.GLOBAL_USER_FOLLOWED],
                {
                    duration: 60_000,
                },
            );

            return (
                <>
                    <p>{`alert: ${current?.event.payload.user?.nickname} and ${waiting.length} waiting`}</p>
                    <button onClick={skip}>skip</button>
                    <button onClick={clear}>clear</button>
                </>
            );

        }

        render(
            <SpiralProvider connection={connect()}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Status/>
                    <Alert/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);

        for (const nickname of ["Alice", "Bob", "Carol"]) {
            act(() => GatewaySocket.last?.push(
                SpiralClientEvent.GLOBAL_USER_FOLLOWED,
                {
                    user: {
                        nickname,
                    },
                },
            ));
        }
        screen.getByText("alert: Alice and 2 waiting");

        act(() => screen.getByText("skip").click());
        screen.getByText("alert: Bob and 1 waiting");

        act(() => screen.getByText("clear").click());
        screen.getByText("alert: undefined and 0 waiting");
    });
});

describe("the state of a SpiralRoomProvider's rooms", () => {
    function Likes() {

        const { count, total } = useCounter(CounterMetric.LIKES);

        return <p>{`likes: ${count} of ${total}`}</p>;

    }

    /** A page that counted five likes of a broadcast, then went: what a reload leaves behind */
    async function countThenLeave(persist?: SpiralRoomProviderProps["persist"]): Promise<void> {
        const { unmount } = render(
            <SpiralProvider connection={connect()}>
                <SpiralRoomProvider
                    room={SOME_ROOM}
                    persist={persist}
                >
                    <Status/>
                    <Likes/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);
        join("first");
        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_REACTION,
            {
                count: 5,
                totalCount: "100",
            },
        ));
        screen.getByText("likes: 5 of 100");
        unmount();
    }

    /** The room's info, which says which broadcast it is on */
    function join(broadcast: string): void {
        act(() => GatewaySocket.last?.push(
            SpiralClientEvent.GLOBAL_ROOM_INFO,
            {},
            SOME_ROOM.channel,
            undefined,
            broadcast,
        ));
    }

    async function load(persist?: SpiralRoomProviderProps["persist"]): Promise<void> {
        render(
            <SpiralProvider connection={connect()}>
                <SpiralRoomProvider
                    room={SOME_ROOM}
                    persist={persist}
                >
                    <Status/>
                    <Likes/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);
    }

    it("is there again after a reload, once the room says it is on the same broadcast", async () => {
        await countThenLeave();

        await load();
        screen.getByText("likes: 0 of undefined");
        join("first");

        await screen.findByText("likes: 5 of 100");
    });

    it("is not, once the room is on another broadcast", async () => {
        await countThenLeave();

        await load();
        join("second");

        await waitFor(() => expect(sessionStorage.length).toBe(0));
        screen.getByText("likes: 0 of undefined");
    });

    it("is not, once it is older than the provider says it is good for", async () => {
        const persist = {
            ttlMs: 0,
        };
        await countThenLeave(persist);

        await load(persist);
        join("first");

        await waitFor(() => expect(sessionStorage.length).toBe(0));
        screen.getByText("likes: 0 of undefined");
    });

    it("is kept nowhere when the provider is told to keep nothing", async () => {
        await countThenLeave(false);

        expect(sessionStorage.length).toBe(0);
    });

    it("is kept in the storage the provider is given, one that answers later included", async () => {
        const kept = new Map<string, string>();
        const persist = {
            storage: {
                getItem: async (name: string) => kept.get(name) ?? null,
                setItem: async (name: string, value: string) => {
                    kept.set(
                        name,
                        value,
                    );
                },
                removeItem: async (name: string) => {
                    kept.delete(name);
                },
            },
        };
        await countThenLeave(persist);
        await waitFor(() => expect([...kept.keys()]).toEqual(["spiral:counter:likes:PLATFORM_TWITCH:somechannel"]));
        expect(sessionStorage.length).toBe(0);

        await load(persist);
        join("first");

        await screen.findByText("likes: 5 of 100");
    });
});

describe("a connection's token", () => {
    function open(jwtKey: SpiralJwtKey, onError: (error: SpiralError) => void = () => undefined) {
        const connection = new SpiralConnection(
            {
                auth: {
                    jwtKey,
                },
            },
            {
                WebSocket: GatewaySocket,
                leaveDelayMs: 0,
                onError,
            },
        );

        return render(
            <SpiralProvider connection={connection}>
                <SpiralRoomProvider room={SOME_ROOM}>
                    <Status/>
                </SpiralRoomProvider>
            </SpiralProvider>,
        );
    }

    it("is asked for each time the connection opens, and may come later", async () => {
        const tokens = ["first", "second"];
        const jwtKey = vi.fn(async () => tokens.shift() ?? "");

        const { unmount } = open(jwtKey);
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);
        expect(new URL(GatewaySocket.last?.url ?? "").searchParams.get("auth.jwtKey")).toBe("first");

        const closed = GatewaySocket.last;
        unmount();
        await waitFor(() => expect(closed?.readyState).toBe(WebSocket.CLOSED));

        open(jwtKey);
        await screen.findByText(`${ConnectionStatus.OPEN} ${SUBSCRIBED}`);
        expect(new URL(GatewaySocket.last?.url ?? "").searchParams.get("auth.jwtKey")).toBe("second");
        expect(jwtKey).toHaveBeenCalledTimes(2);
    });

    it("that is empty, or that could not be got, is told as an error and opens no connection", async () => {
        const onError = vi.fn();

        open(
            "",
            onError,
        );
        await waitFor(() => expect(onError).toHaveBeenCalledExactlyOnceWith(expect.any(MissingTokenError)));
        cleanup();

        const failure = new Error("the token server is down");
        open(
            () => {
                throw failure;
            },
            onError,
        );
        await waitFor(() => expect(onError).toHaveBeenLastCalledWith(expect.objectContaining(
            {
                name: "MissingTokenError",
                cause: failure,
            },
        )));

        screen.getByText(`${ConnectionStatus.CLOSED} ${SpiralErrorCode.SPIRAL_ERROR_CODE_INVALID_OPTIONS}`);
        expect(GatewaySocket.opened).toBe(0);
    });
});
