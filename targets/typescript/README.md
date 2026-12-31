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

Node.js 22 or later has the `WebSocket` the clients use. On an older one, pass the `ws` package's (see Connecting). Guides and the API key are at [eulerstream.com/docs/spiral](https://www.eulerstream.com/docs/spiral?utm_source=eulerstream_euler_spiral_sdk_typescript&utm_medium=referral&utm_campaign=readme_text).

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

## Events

An event has a `type`, a `context` that says where it came from, and a `payload`. The client emits it under its type.

```json
{
  "type": "GlobalGiftSentEvent",
  "context": { "channel": "someuser", "platformContext": { "platform": "PLATFORM_TIKTOK", "platformEventId": "7412…" }, "serverContext": { "serverTsMs": "1766…" } },
  "payload": {
    "user": { "username": "alice" },
    "tiktok": { "method": "TikTokGiftEvent", "msgId": "7412…", "payload": { "giftId": "5655", "repeatCount": 3 } }
  }
}
```

An event that more than one platform has is a `Global…Event`. The platform's own event is beside the shared fields, under the platform's word: `payload.tiktok`, `payload.twitch`. An event only one platform has goes out under that platform's own name. `context.platformContext.platform` says the platform of every event of a room.

| Event | Fires for |
|---|---|
| `SpiralClientEvent`, e.g. `SpiralClientEvent.GLOBAL_MESSAGE_SENT` for `GlobalMessageSentEvent` | Every event that can arrive, typed. A platform's own event that a global one carries, e.g. `KickChatMessageEvent`, arrives inside it and has no name here; its type is exported. |
| A TikTok message, e.g. `SpiralClientEvent.TIKTOK_CHAT_MESSAGE` for what TikTok calls `WebcastChatMessage` | TikTok's own message with every field it has, whether it arrived on its own or as what a global event was made from. |
| `unknown` | A type this version of the package has no name for. Nothing is dropped. |
| `frame` | Every event, before the one named for it. |
| `open`, `close(code: ClientCloseCode, reason)`, `error(spiralError)` | Connection lifecycle and unreadable messages. |

An enum is its name (`"GLOBAL_POLL_STATUS_OPEN"`), and the package exports each one. A 64-bit number is a string, and bytes are base64. A field is always sent when it is zero or an empty list. TikTok's own messages keep TikTok's numbers for their enums.

Command replies arrive as `GlobalCommandEvent` and are also emitted under that name.

There is no automatic reconnect. Subscriptions belong to the connection, so after `close` call `connect()` and then `subscribe()` again for every room you want. A new connection starts with none.

Listeners run inside the connection's message handler. A listener that throws behaves as it would on any event emitter: in Node it becomes an uncaught exception.

## Close codes

`close` gives a `ClientCloseCode` and a sentence that says why.

| Code | `CLIENT_CLOSE_CODE_…` | What to do |
|---|---|---|
| `1000` | `NORMAL` | Nothing: you closed it. |
| `1008` | `SLOW_CLIENT` | Too many messages were waiting to be sent. Reconnect, and read them as they arrive. |
| `1011` | `INTERNAL_SERVER_ERROR` | Reconnect with backoff. |
| `1012` | `SERVICE_RESTART` | Reconnect with backoff. |
| `4400` | `INVALID_OPTIONS` | Correct the parameters. The same ones are refused again. |
| `4401` | `INVALID_AUTH` | Check the API key, the JWT or the TikTok login, and that your plan has what was asked for. |
| `4403` | `NO_PERMISSION` | Check what the key or the JWT may connect to. |
| `4408` | `KEEPALIVE_TIMEOUT` | The client stopped answering pings. Reconnect. |
| `4429` | `TOO_MANY_CONNECTIONS` | A limit was reached. Close another connection, or wait for the limit to reset. |
| `4555` | `MAX_LIFETIME_EXCEEDED` | The connection was open for 48 hours. Reconnect. |
| `4558` | `NO_SUBSCRIPTION` | A multiplexed connection held no subscription for 60 seconds, from when it opened or from when it left its last room. Connect when you have a room to join. |

A direct connection has one room and closes with it, so it can also carry a `TikTokClientCloseCode`: `4404` when the room is offline and `4005` when the stream ends, on every platform, and TikTok's own `4006`, `4423`, `4500`, `4556` and `4557`. `4423` is a LIVE that is on but not open to the viewer: the reason is the word of its restriction, such as `limited_audience`, `age_restricted` or `subscribers_only`.

## The legacy client

`TikTokSpiralClient`, on `./legacy`, speaks the `ws.eulerstream.com` contract: one TikTok room over a WebSocket, no commands. It alone has a `schemaVersion`, in its `features`: `"v1"`, `"v2"` (the default) or `"v3"`, which also types its events.

```ts
import { TikTokSpiralClient } from "@eulerstream/euler-spiral-sdk/legacy";

const client = new TikTokSpiralClient({ uniqueId: "@someuser", apiKey: process.env.EULER_API_KEY });
```

## Browsers

**The credential is in the URL.** A browser cannot set a header on a `WebSocket` or an `EventSource`, so the key travels as a query parameter (`auth.jwtKey`; `jwtKey` on the legacy client). Whatever a page connects with can be read by whoever opens the page. A page must therefore use a JWT that your server created for that visitor, and never an API key.

**Other origins.** A WebSocket is not subject to CORS, and the gateway does not check `Origin`. The SSE routes answer `Access-Control-Allow-Origin: *` and never allow credentials, so a page on any origin can open a stream. A reader that sends its key in an `x-jwt-key` header instead (`fetch` can, `EventSource` cannot) is preflighted by the browser, and the gateway answers that `OPTIONS` request.

**Closes.** `EventSource` shows neither the status nor the body of a response. The gateway therefore answers an SSE request with a `200` stream whatever happens, and says why the stream ends, a refused connection included, in a last `close` event that carries the code and reason. The client hands them to its `close` listeners, as the WebSocket client does, and closes the `EventSource` so that the browser does not reconnect. A browser's `WebSocket` sends only `1000` or `3000` to `4999` as a close code, and at most 123 bytes of reason: `close(code, reason)` with anything else closes the socket without them.

**Bundlers.** No polyfill is needed. The builds are ES modules with bare imports of `eventemitter3` and `zod`, so a page without a bundler needs an import map.

Under a Content-Security-Policy without `'unsafe-eval'` the clients work, but zod tries `new Function` once when it is first imported, and the browser reports that as a violation. To avoid the report, import a module that calls `z.config({ jitless: true })` before the first import of the client.

## gRPC (Node.js only)

`SpiralGrpcClient`, on `@eulerstream/euler-spiral-sdk/server`, connects over gRPC instead of a WebSocket.

It takes the same connection parameters and has the same events and methods. protobuf is only the envelope: a frame holds the event's type, its context, and its JSON as a `google.protobuf.Struct`, so an event reads the same as over a WebSocket. This entry is the only one that decodes protobuf. The mode picks the call: a direct connection is one request and a stream of events, a multiplexed one is a bidirectional stream.

```ts
import { ConnectionMode, Platform, PlatformName } from "@eulerstream/euler-spiral-sdk/server";
import { SpiralGrpcClient } from "@eulerstream/euler-spiral-sdk/server";

const direct = new SpiralGrpcClient({
  mode: ConnectionMode.DIRECT,
  auth: { apiKey: process.env.EULER_API_KEY! },
  platform: PlatformName.TWITCH,
  uniqueId: "xqc",
});

const multiplexed = new SpiralGrpcClient({
  mode: ConnectionMode.MULTIPLEXED,
  auth: { apiKey: process.env.EULER_API_KEY! },
});

await multiplexed.connect();
await multiplexed.subscribe(Platform.PLATFORM_TWITCH, "xqc");
```

The credential travels as call metadata (`x-api-key` or `x-jwt-key`). A direct connection cannot send commands: they reject with `SPIRAL_ERROR_CODE_UNSUPPORTED`. When the gateway closes a stream, the `close` event carries the Spiral close code from the `spiral-close-code` trailer.

Another language needs a client generated from the gateway's protos: `v1/protocol/gateway.proto` and what it imports. They are not in this package, but in [`proto`](https://github.com/EulerStream/Euler-Spiral-Sdk/tree/master/proto) in its repository. `Direct` and `Multiplexed` both take a `CommandFrame`. A `Struct` has every number as a double, which is why 64-bit ids are strings.

The same entry holds what a gRPC server for this contract needs: `spiralGatewayService` (the grpc-js service definition, in which every message crosses as bytes) and the mapping between Spiral close codes and gRPC statuses.

## License

This package is licensed under a modified AGPL License: the GNU AGPL-3.0 with additional permissions and exceptions under its section 7. See the `LICENSE` file in this package for details.
