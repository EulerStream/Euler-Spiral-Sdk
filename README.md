# EulerStream Spiral SDK

SDKs for Spiral, the [Euler Stream](https://www.eulerstream.com?utm_source=eulerstream_euler_spiral_sdk&utm_medium=referral&utm_campaign=readme_text) API for LIVE events. Receive the chat, gifts, likes and viewers of TikTok LIVE, Twitch, Kick, YouTube, Shopee, Whatnot and eBay rooms as strongly-typed JSON, with as many rooms as you like on one connection.

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white&style=flat-square)](https://www.linkedin.com/in/isaackogan/)
[![Patrons](https://www.eulerstream.com/api/pips/patrons?v=002)](https://www.eulerstream.com/?utm_source=eulerstream_euler_spiral_sdk&utm_medium=referral&utm_campaign=readme_badge)
![Connections](https://tiktok.eulerstream.com/analytics/pips)
![Stars](https://img.shields.io/github/stars/EulerStream/Euler-Spiral-Sdk?style=flat&color=0274b5&alt=1)
![Issues](https://img.shields.io/github/issues/EulerStream/Euler-Spiral-Sdk)

## Enterprise Solutions

<table>
<tr>
    <td><br/><img width="180px" style="border-radius: 10px" src="https://raw.githubusercontent.com/isaackogan/TikTokLive/master/.github/SquareLogo.png"><br/><br/></td>
    <td>
        <a href="https://www.eulerstream.com?utm_source=eulerstream_euler_spiral_sdk&utm_medium=referral&utm_campaign=readme_text">
            <strong>Euler Stream</strong> is a paid TikTok LIVE service providing managed TikTok LIVE WebSocket connections, increased access, TikTok LIVE alerts, JWT authentication and more.
        </a>
    </td>
</tr>
</table>

## Community

Join the [EulerStream discord](https://www.eulerstream.com/discord) for questions, concerns, or just a good chat.

## Installation

For Node.js, or a page without React:

```bash
npm install @eulerstream/euler-spiral-sdk
# or
pnpm add @eulerstream/euler-spiral-sdk
```

For a stream overlay or any other React app:

```bash
npm install @eulerstream/spiral-react-sdk
# or
pnpm add @eulerstream/spiral-react-sdk
```

## Supported Runtimes

| Runtime              | Import                                  | Notes                                                                                        |
| -------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Node.js** (≥ 22)   | `@eulerstream/euler-spiral-sdk/server`  | WebSocket, SSE and gRPC. An older Node.js has no global `WebSocket`; pass the `ws` package's. |
| **Browser**          | `@eulerstream/euler-spiral-sdk/browser` | WebSocket and SSE. Connect with a JWT, never an API key.                                     |
| **React** (≥ 18)     | `@eulerstream/spiral-react-sdk`         | Hooks over one WebSocket. It exports everything of `/browser` too.                           |

All builds are ESM. There is no CommonJS build.

## Quick Start

### TypeScript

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

The [TypeScript README](targets/typescript/README.md) describes the clients, their options, the events and how to log in to TikTok.

### React

The rooms are named once, on a provider, and the hooks below it give their state. Several rooms on several platforms read as one.

```tsx
import { Platform, SpiralConnection, SpiralProvider, SpiralRoomProvider, useChat, useViewerCount } from "@eulerstream/spiral-react-sdk";

const connection = new SpiralConnection({ auth: { jwtKey: "eyJ..." } });

function Overlay() {
  const messages = useChat({ limit: 20 });
  const viewers = useViewerCount();

  return <p>{viewers ?? "–"} watching, {messages.length} messages</p>;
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

The [React README](targets/react/README.md) describes the providers, every hook, what is saved across a reload and the errors.

## What You Get

1. `SpiralWsClient`, `SpiralSseClient` and `SpiralGrpcClient`: one client for each transport, with the same events.
2. Global events, such as `GlobalMessageSentEvent` and `GlobalGiftSentEvent`: one shape for what several platforms have, with the platform's own event inside it.
3. `SpiralClientEvent`: the name of every event, which types what its listener is given.
4. React hooks for overlays: `useChat`, `useViewerCount`, `useCounter`, `useLatestEvent`, `useEventQueue` and more.
5. The protocol itself, for a client in another language.

| Path | What it contains |
|---|---|
| [`proto/v1`](proto/v1) | The protocol: every platform's events, the commands, the close and error codes, and the gRPC gateway. |
| [`targets/typescript`](targets/typescript) | `@eulerstream/euler-spiral-sdk`, the client for browsers and Node.js. |
| [`targets/react`](targets/react) | `@eulerstream/spiral-react-sdk`, hooks for React on top of that client. |

## Close Codes

`ClientCloseCode` is exported from both packages.

```ts
export enum ClientCloseCode {
  // Standard
  CLIENT_CLOSE_CODE_NORMAL = 1000,
  CLIENT_CLOSE_CODE_SLOW_CLIENT = 1008,
  CLIENT_CLOSE_CODE_INTERNAL_SERVER_ERROR = 1011,
  CLIENT_CLOSE_CODE_SERVICE_RESTART = 1012,

  // Custom (4000–4999)
  CLIENT_CLOSE_CODE_INVALID_OPTIONS = 4400,
  CLIENT_CLOSE_CODE_INVALID_AUTH = 4401,
  CLIENT_CLOSE_CODE_NO_PERMISSION = 4403,
  CLIENT_CLOSE_CODE_KEEPALIVE_TIMEOUT = 4408,
  CLIENT_CLOSE_CODE_TOO_MANY_CONNECTIONS = 4429,
  CLIENT_CLOSE_CODE_MAX_LIFETIME_EXCEEDED = 4555,
  CLIENT_CLOSE_CODE_NO_SUBSCRIPTION = 4558,
}
```

What to do about each one, and the codes that only a connection to a single room has, are in the [TypeScript README](targets/typescript/README.md#close-codes).

## Documentation

Guides and API keys are at [eulerstream.com/docs/spiral](https://www.eulerstream.com/docs/spiral?utm_source=eulerstream_euler_spiral_sdk&utm_medium=referral&utm_campaign=readme_text).

## License

A modified AGPL license: the GNU AGPL-3.0 with additional permissions and exceptions under its section 7. See [LICENSE](LICENSE).
