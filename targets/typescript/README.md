# @eulerstream/euler-spiral-sdk

Euler Stream Spiral: one connection, any number of TikTok LIVE, Twitch, Kick, YouTube, Shopee, Whatnot and eBay rooms. Every event is JSON, whichever way it arrives.

| Import | For |
|---|---|
| `@eulerstream/euler-spiral-sdk/browser` | A page: the WebSocket and SSE clients, and the types of every event |
| `@eulerstream/euler-spiral-sdk/server` | Node.js: the same, the gRPC client, and what a gRPC gateway serves |
| `@eulerstream/euler-spiral-sdk/legacy` | The client of the older `ws.eulerstream.com` contract, in a page or in Node.js |

There is no import without one of these. A browser build that imports `/server` is refused with an error that says so, and nothing of gRPC or protobuf is in the other two.

## Install

```shell
npm install @eulerstream/euler-spiral-sdk
```

Node.js 22 or later has the `WebSocket` the clients use. On an older one, pass the `ws` package's (see Connecting). Guides and the API key are at [eulerstream.com/docs/spiral](https://www.eulerstream.com/docs/spiral).

## Quick start

```ts
import { ConnectionMode, Platform, SpiralWsClient, SpiralClientEvent } from "@eulerstream/euler-spiral-sdk/server";

const client = new SpiralWsClient({
  mode: ConnectionMode.MULTIPLEXED,
  auth: { apiKey: process.env.EULER_API_KEY! },
});

client.on(SpiralClientEvent.GLOBAL_MESSAGE_SENT, ({ context, payload }) => {
  console.log(`[${context.channel}] ${payload.user?.username}: ${payload.text}`);
});

await client.connect();
await client.subscribe(Platform.PLATFORM_TWITCH, "xqc");
```

In a page, import from `@eulerstream/euler-spiral-sdk/browser` and authenticate with `auth: { jwtKey }` (see Browsers).

## Connecting

A client takes the connection parameters, then its options.

The parameters are checked when the client is made, and ride on the connection URL as query parameters:

| Parameter | |
|---|---|
| `mode` | `ConnectionMode.MULTIPLEXED`: one connection, rooms joined with `subscribe`. `ConnectionMode.DIRECT`: one connection for one room. `SpiralSseClient` only takes `DIRECT`. |
| `auth` | `{ apiKey }` or `{ jwtKey }`, never both. |
| `platform`, `uniqueId`, `options` | The room of a direct connection, i.e. `platform: PlatformName.TWITCH, uniqueId: "xqc"`, with that platform's options. A leading `@` makes no difference. On YouTube it is always the channel's handle; `subscribe` also takes a channel or video id. |

Each enum's value is the word the URL carries (`ConnectionMode.DIRECT` is `direct`), so a URL written by hand uses the plain words. Each client sets its own transport, so it is not a parameter. Commands and events name a platform with the `Platform` enum instead (`PLATFORM_TWITCH`); `PLATFORMS` and `PLATFORM_NAMES` go from one to the other.

The options:

| Option | Default | |
|---|---|---|
| `hostname` | `spiral.eulerstream.com` | The gateway's host. A local host is reached without TLS. |
| `commandTimeoutMs` | `10000` | How long a command waits for its reply. `Infinity` waits until the socket closes. |
| `WebSocket` | `globalThis.WebSocket` | Pass `WebSocket` from the `ws` package on Node versions without a global one (before 22). |
| `EventSource` | `globalThis.EventSource` | For the SSE client, where the runtime has none. |

Parameters the schema rejects throw `SPIRAL_ERROR_CODE_INVALID_OPTIONS` with the `ZodError` as `cause`.

`connect()` resolves once the connection is open; calling it again while connected or connecting returns the same attempt. It rejects with `SPIRAL_ERROR_CODE_CONNECT_FAILED` when the gateway refuses or the connection closes first. `close()` rejects every in-flight command with `SPIRAL_ERROR_CODE_CLOSED` straight away, and `connect()` may be called again immediately after it.

## Commands

`subscribe(platform, channel, options?)`, `unsubscribe(platform, channel)` and `subscriptions()` send a command and resolve with its result (`SubscribeResult`, `UnsubscribeResult`, `SubscriptionsResult`). The client fills in `context.correlationId`.

`options` are the platform's own, and all of them may be left out:

```ts
await client.subscribe(Platform.PLATFORM_TIKTOK, "someuser", { useEnterpriseApi: true });
await client.subscribe(Platform.PLATFORM_EBAY, "2XHdS5VmFf1mH2FF", { region: "GB" });
```

A command rejects with a `SpiralError`. Its `code` is a `SpiralErrorCode` from the proto (`v1/protocol/errors.proto`), the same enum every target raises:

- `SPIRAL_ERROR_CODE_NOT_CONNECTED`: `connect()` has not resolved.
- `SPIRAL_ERROR_CODE_TIMEOUT`: no reply within `commandTimeoutMs`.
- `SPIRAL_ERROR_CODE_CLOSED`: the connection closed first. `closeCode` carries the gateway's `ClientCloseCode` (`v1/protocol/close.proto`), e.g. `CLIENT_CLOSE_CODE_INVALID_AUTH`.
- `SPIRAL_ERROR_CODE_DECODE`: the reply was unreadable or of the wrong type.

## TikTok logins

Some TikTok chats and streams are only visible to a logged-in user. A login is an access token of your TikTok OAuth app (`oAuthToken`, with the `webcast:fetch` scope), or the two cookies of a TikTok session, never both.

| Connection | OAuth token | TikTok session |
|---|---|---|
| Direct | `options: { oAuthToken }` | `options: { cookies: { sessionId, ttTargetIdc } }` |
| Multiplexed, on each `subscribe` | `{ xOauthToken }` | `{ xCookieHeader: "sessionid=…; tt-target-idc=…" }` |
| The legacy client | `oAuthToken` | `sessionId` and `ttTargetIdc` |

```ts
const client = new SpiralWsClient({
  mode: ConnectionMode.DIRECT,
  auth: { apiKey: process.env.EULER_API_KEY! },
  platform: PlatformName.TIKTOK,
  uniqueId: "tv_asahi_news",
  options: { oAuthToken: accessToken },
});
```

These go with an API key. A JWT carries its login inside it, put there when it is created, and another one sent beside it is refused. A token is checked when a room is joined: the rooms already joined keep running after it expires. A login that cannot be used is refused with a message that says why, and the room is never connected logged out instead.

