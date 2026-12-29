# Working on @eulerstream/euler-spiral-sdk

What a customer reads is in `README.md`, which goes to npm with `dist`. This file does not.

## The source

- `src/common`: what runs in a page and in Node.js alike: the events, the codes, a connection's options, and the WebSocket and SSE clients.
- `src/browser`: what a page imports. Nothing is a page's alone yet.
- `src/server`: what needs Node.js, which is gRPC.
- `src/legacy`: the older `ws.eulerstream.com` contract. It runs anywhere too.

`browser`, `server` and `legacy` each re-export `common`, which cannot be imported itself. In each, `clients` holds what a caller uses and `transports` the connection under it, a folder for each protocol. `schemas` holds the zod schemas and the types, with what is generated from the protos in `schemas/generated`; functions are never there, but in a `utilities.ts` beside what uses them.

Everything but `server` is type-checked without Node's types, and the build fails when any of it reaches `server`, gRPC or protobuf.

The protobuf messages Euler Stream's own servers speak to each other are not in this repository.

## Tests

- `pnpm test`: the specs in Node.
- `pnpm test:browser`: the specs in Chromium, against the built `dist`. Run `pnpm build` first; a `dist` that is older than `src` is refused. It uses Playwright's own Chromium when that has been downloaded, and otherwise the Google Chrome installed on the machine. On a machine with neither, run `pnpm exec playwright install chromium` once.

## Regenerating

After changing a `.proto` in `proto`, at the root of the repository, run `pnpm generate` (needs `protoc` on the PATH). It writes the events' types, the codes and the gRPC envelope, all committed.

TikTok's types come from `tiktok-live-proto-full-types`, a dev dependency whose types the build copies into ours. Keep its version equal to that of the TikTok protos the gateway decodes with.
