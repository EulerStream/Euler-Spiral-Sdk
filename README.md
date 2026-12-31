# Euler Spiral SDK

Spiral is Euler Stream's API for LIVE events. It sends the events of TikTok LIVE, Twitch, Kick, YouTube, Shopee, Whatnot and eBay rooms as JSON, over WebSocket, SSE or gRPC. One connection follows one room, or as many as you subscribe it to.

This repository holds Spiral's protocol and its clients.

| Path | What it holds |
|---|---|
| [`proto/v1`](proto/v1) | The protocol: every platform's events, the commands, the close and error codes, and the gRPC gateway. |
| [`targets/typescript`](targets/typescript) | `@eulerstream/euler-spiral-sdk`, the client for browsers and Node.js. |
| [`targets/react`](targets/react) | `@eulerstream/spiral-react-sdk`, hooks for React on top of that client: stream overlays and pages. |

## Install

```shell
npm install @eulerstream/euler-spiral-sdk
```

## Example

```ts
import { ConnectionMode, Platform, SpiralClientEvent, SpiralWsClient } from "@eulerstream/euler-spiral-sdk/server";

const client = new SpiralWsClient({
  mode: ConnectionMode.MULTIPLEXED,
  auth: { apiKey: process.env.EULER_API_KEY! },
});

client.on(SpiralClientEvent.GLOBAL_MESSAGE_SENT, ({ context, payload }) => {
  console.log(`[${context.channel}] ${payload.user?.username}: ${payload.text}`);
});

await client.connect();
await client.subscribe(Platform.PLATFORM_TWITCH, "somechannel");
```

In a page, import from `@eulerstream/euler-spiral-sdk/browser` and connect with a JWT, never an API key. The package's [README](targets/typescript/README.md) describes the clients, the events and the close codes.

## React

```shell
npm install @eulerstream/spiral-react-sdk
```

`@eulerstream/spiral-react-sdk` is hooks for a stream overlay or any React page. The rooms are named once, on a provider, and the hooks below it give their chat, viewers, likes and alerts. Several rooms on several platforms read as one.

```tsx
import { Platform, SpiralConnection, SpiralProvider, SpiralRoomProvider, useChat, useViewerCount } from "@eulerstream/spiral-react-sdk";

const connection = new SpiralConnection({ auth: { jwtKey } });

function Overlay() {
  const messages = useChat({ limit: 20 });
  const viewers = useViewerCount();

  return <p>{viewers ?? "–"} watching, {messages.length} messages</p>;
}

<SpiralProvider connection={connection}>
  <SpiralRoomProvider room={{ platform: Platform.PLATFORM_TIKTOK, channel: "somecreator" }}>
    <Overlay />
  </SpiralRoomProvider>
</SpiralProvider>
```

Its [README](targets/react/README.md) describes the providers, the hooks, what is saved across a reload and the errors.

## Documentation

Guides and API keys are at [eulerstream.com/docs/spiral](https://www.eulerstream.com/docs/spiral).

## License

A modified AGPL license: the GNU AGPL-3.0 with additional permissions and exceptions under its section 7. See [LICENSE](LICENSE).
