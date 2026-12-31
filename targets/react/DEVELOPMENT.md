# Working on @eulerstream/spiral-react-sdk

What a customer reads is in `README.md`, which goes to npm with `dist`. This file does not.

## The source

- `src/core`: what is not React. `connection.ts` is the connection that follows its subscriptions and holds its state in a zustand store, and `errors.ts` is every error the package raises.
- `src/providers`: the two providers, `SpiralProvider` for the connection and `SpiralRoomProvider` for the rooms and where their state is saved.
- `src/hooks`: one file for each hook, named for it.

Each folder has an `index.ts` that exports what is in it, and `src/index.ts` exports those three and the Spiral SDK's browser entry. Files import each other directly, not through an `index.ts`.

A hook that keeps state for a room keeps it with `useRoomState`, in `src/hooks/use-room-state.ts`, which is what saves it and takes it up again after a reload. It is not exported from the package.

Nothing here may import `@eulerstream/euler-spiral-sdk/server`: that entry is Node's, with gRPC. A page imports `/browser`.

## The Spiral SDK it stands on

`package.json` names a version of `@eulerstream/euler-spiral-sdk` on npm, and `pnpm-lock.yaml` here is of an install on its own, outside any workspace: that is what CI and the release run, and what a customer gets. Inside the TikTok-Nest-Servers workspace the same name is the workspace's copy.

So a change here that needs something new in the SDK is released after the SDK's own release, with the version in `package.json` raised to it.

## Tests

`pnpm test` runs the specs in Node with jsdom. They render real components against a socket that stands in for the gateway, in `test/hooks.spec.tsx`, and go through the package's own exports.
