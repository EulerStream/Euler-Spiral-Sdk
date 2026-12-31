# @eulerstream/spiral-react-sdk

Euler Stream Spiral for React: hooks for the chat, gifts, likes and viewers of TikTok LIVE, Twitch, Kick, YouTube, Shopee, Whatnot and eBay rooms. It is made for stream overlays, and works in any page.

One connection carries every room. You name the rooms once, on a provider, and the hooks below it give you their state.

## Install

```shell
npm install @eulerstream/spiral-react-sdk
```

It needs React 18 or later. Everything of [`@eulerstream/euler-spiral-sdk`](https://www.npmjs.com/package/@eulerstream/euler-spiral-sdk) for a page is exported from here too, so one import is enough. Guides and tokens are at [eulerstream.com/docs/spiral](https://www.eulerstream.com/docs/spiral?utm_source=eulerstream_euler_spiral_sdk_react&utm_medium=referral&utm_campaign=readme_text).

## Quick start

```tsx
import {
  CounterMetric,
  Platform,
  SpiralConnection,
  SpiralProvider,
  SpiralRoomProvider,
  useChat,
  useCounter,
  useViewerCount,
} from "@eulerstream/spiral-react-sdk";

const connection = new SpiralConnection({ auth: { jwtKey: "eyJ..." } });

function Overlay() {
  const messages = useChat({ limit: 20 });
  const viewers = useViewerCount();
  const likes = useCounter(CounterMetric.LIKES);

  return (
    <>
      <p>{viewers ?? "–"} watching, {likes.total ?? likes.count} likes</p>
      <ul>
        {messages.map(({ event }) => (
          <li key={event.context.serverContext?.serverEventId}>
            <b>{event.payload.user?.nickname}</b> {event.payload.text}
          </li>
        ))}
      </ul>
    </>
  );
}

export function App() {
  return (
    <SpiralProvider connection={connection}>
      <SpiralRoomProvider room={{ platform: Platform.PLATFORM_TIKTOK, channel: "somecreator" }}>
        <Overlay />
      </SpiralRoomProvider>
    </SpiralProvider>
  );
}
```

## The connection

`SpiralConnection` is one multiplexed WebSocket that looks after itself. It opens when the first room is named, joins a room once however many providers name it, and closes when the last room is left. Nothing calls `connect()`.

```ts
new SpiralConnection({ auth: { jwtKey } }, options);
```

`jwtKey` is a token, or a function that returns one. The function is called each time the connection is about to open, so it can fetch a fresh token, and it may be async:

```ts
new SpiralConnection({ auth: { jwtKey: "eyJ..." } });
new SpiralConnection({ auth: { jwtKey: () => new URLSearchParams(location.search).get("jwt") ?? "" } });
new SpiralConnection({ auth: { jwtKey: async () => (await fetch("/api/spiral-token")).text() } });
```

A page must use a JWT that your server made for that visitor, never an API key: whatever a page connects with can be read by whoever opens it.

| Option | Default | |
|---|---|---|
| `onError` | logs to the console | Called with each failure: see Errors. |
| `leaveDelayMs` | `1000` | How long a room nobody names is kept, so that a remount does not leave and rejoin it. |
| `hostname` | `spiral.eulerstream.com` | The gateway's host. |
| `commandTimeoutMs` | `10000` | How long a subscribe waits for its answer. |

## Providers

`SpiralProvider` gives the connection to everything below it.

`SpiralRoomProvider` names the rooms. It takes `room` or `rooms`, never both, and keeps them subscribed for as long as it is mounted:

```tsx
<SpiralRoomProvider room={{ platform: Platform.PLATFORM_TIKTOK, channel: "somecreator" }}>

<SpiralRoomProvider rooms={[
  { platform: Platform.PLATFORM_TIKTOK, channel: "somecreator" },
  { platform: Platform.PLATFORM_TWITCH, channel: "somecreator" },
]}>
```

A hook answers for the rooms of the nearest `SpiralRoomProvider` above it. With several rooms, it answers for all of them as one: the chat is one list, the viewers are added up. To keep two streamers apart, give each their own provider. Providers nest, and a room named by more than one is still joined once.

A room may carry its platform's options, e.g. `{ platform: Platform.PLATFORM_SHOPEE, channel: "...", options: { region: "TH" } }`.

## Hooks

| Hook | Gives |
|---|---|
| `useChat({ limit })` | The latest messages of the rooms as one list, oldest first, each `{ room, event }`. A deleted message is removed, and so are those of a user who was banned. `limit` is 50 when left out. |
| `useViewerCount()` | How many are watching the rooms now, added up. `undefined` until a room has said. |
| `useCounter(metric)` | `{ count, total }` for `CounterMetric.LIKES`, `FOLLOWS` or `SHARES`. `count` is since the component began; `total` is the platform's own running total, where it gives one. |
| `useLatestEvent(name)` | The last event of a type, with its room, e.g. the latest follower. `undefined` until one has come. |
| `useEventQueue(names, options)` | Events one at a time, each for a while: see below. |
| `useRoomInfo()` | For each room, `{ room, info }`: its broadcaster, title, cover and start, as it stood when it was joined. |
| `useRoomSubscriptions()` | For each room, `{ room, subscription }`: the gateway's answer to its subscribe, or the error. `undefined` until one of the two is known. |
| `useConnectionStatus()` | `ConnectionStatus.CONNECTING`, `OPEN` or `CLOSED`. |
| `useRoomEvent(names, listener)` | Calls the listener with each event of the provider's rooms, and the room it came from. |
| `useSpiralEvent(names, listener)` | The same for every room on the connection, whichever provider named it. |
| `useSpiral()` | The connection itself. |
| `useSpiralRooms()` | The rooms of the provider above. |

An event's name is a member of `SpiralClientEvent`, and it types the event the listener is given. `names` may be one name or a list; with a list, checking `event.type` narrows the payload.

```tsx
useRoomEvent(SpiralClientEvent.GLOBAL_GIFT_SENT, ({ payload }, room) => {
  console.log(`${payload.user?.nickname} sent ${payload.count} × ${payload.giftName} in ${room.channel}`);
});
```

### One at a time

`useEventQueue` is for an alert box. Events wait in a line, and each gets its turn on screen:

```tsx
const { current, waiting, skip, clear } = useEventQueue(
  [SpiralClientEvent.GLOBAL_GIFT_SENT, SpiralClientEvent.GLOBAL_USER_FOLLOWED],
  {
    duration: 5000,
    // A single Rose does not get an alert
    filter: ({ event }) => event.type !== SpiralClientEvent.GLOBAL_GIFT_SENT || event.payload.count > 1,
    // Gifts go before follows
    compare: (first, second) => Number(second.event.type === SpiralClientEvent.GLOBAL_GIFT_SENT) - Number(first.event.type === SpiralClientEvent.GLOBAL_GIFT_SENT),
  },
);
```

`current` is the event whose turn it is, or `undefined`. `waiting` is the line behind it. `skip()` ends the current turn now and `clear()` empties the line. `filter` says whether an event may wait at all, and `compare` orders those waiting, as `Array.sort` reads it; the one on screen is never interrupted.

## State across a reload

The chat, the counters, the latest event and the viewer count are saved, so that reloading the page does not start them from nothing. That is set on the room provider:

```tsx
<SpiralRoomProvider room={room}>                                          {/* session storage, for an hour */}
<SpiralRoomProvider room={room} persist={{ storage: localStorage, ttlMs: 600_000 }}>
<SpiralRoomProvider room={room} persist={{ storage: myStorage }}>
<SpiralRoomProvider room={room} persist={false}>                          {/* nothing is saved */}
```

`storage` is any object with `getItem(name)`, `setItem(name, value)` and `removeItem(name)`, each of which may return a promise, so a database fits as well as the browser's own storages.

What is saved always expires: after `ttlMs`, an hour when left out, and as soon as its room is on another broadcast. It is written at most once a second, and taken up again once the room has been joined.

## Errors

Every failure is given to the connection's `onError`, and logged to the console when there is none:

```ts
new SpiralConnection({ auth: { jwtKey } }, { onError: (error) => report(error) });
```

| Error | When |
|---|---|
| `SubscribeRefusedError` | The gateway refused a room. It has the `platform`, the `channel` and the gateway's `result`. An offline room is not an error: its `subscription.result` says so. |
| `MissingTokenError` | `jwtKey` was empty, or its function threw or returned nothing. |
| `MissingProviderError` | A hook was called with no `SpiralProvider` or `SpiralRoomProvider` above it. It is thrown, not given to `onError`. |
| `SpiralError` with a `closeCode` | The connection closed or could not open. Reported once, however many rooms it had. |

Each one is a `SpiralError`, so `error instanceof SpiralError` covers them all. A refused room also has its error in `useRoomSubscriptions`.

## Not yet

- **A closed connection stays closed** until a room is named again. It does not reconnect by itself.
- **A room's channel has to be written as the gateway names it** on the room's events. For TikTok that is lowercase with no `@`; written otherwise, the room is joined but its hooks are given nothing.
- **A TikTok gift streak arrives as several gift events**, each with the count so far. Nothing here folds them into one yet.

## License

A modified AGPL license: the GNU AGPL-3.0 with additional permissions and exceptions under its section 7. See [LICENSE](LICENSE).
