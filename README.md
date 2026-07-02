# LocalDrop

LocalDrop is a React + TypeScript app for peer-to-peer file sharing. Users create or join a room, the server helps both browsers find each other, and the file data moves directly between the browsers over WebRTC.

The app does not upload files to the server. The server only handles room management and WebRTC signaling.

## Features

- Create or join a room with a short room code.
- Connect two peers using Socket.IO signaling and WebRTC.
- Send files in 64 KB chunks over a WebRTC data channel.
- Show live transfer progress for sender and receiver.
- Cancel an active transfer without leaving the room.
- Handle peer disconnects during transfer with a clear error.
- Keep the screen awake during room usage where supported by the browser.
- Pause the inactivity timeout while a transfer is active.

## Tech Stack

- React 19
- TypeScript
- Vite
- Tailwind CSS
- Express
- Socket.IO
- WebRTC data channels

## Project Logic

LocalDrop has two main parts:

- `server.ts`: runs the Express and Socket.IO server.
- `src/lib/p2p.ts`: manages the browser-to-browser WebRTC connection and file transfer.

The server is not a file server. It only coordinates connection setup:

1. A user creates or joins a room from the UI.
2. The client emits `join-room` through Socket.IO.
3. The first user in a room receives `created`.
4. The second user receives `joined`.
5. When two users are present, the server emits `ready`.
6. The initiating peer creates a WebRTC offer.
7. The other peer receives the offer and sends an answer.
8. Both peers exchange ICE candidates through Socket.IO.
9. Once WebRTC connects, file data is sent directly over the data channel.

## File Transfer Implementation

The transfer logic lives in `src/lib/p2p.ts`.

When a file is selected:

1. `Room.tsx` calls `P2PClient.sendFile(file)`.
2. `sendFile` verifies that the WebRTC data channel is open.
3. The sender first sends metadata:

```ts
{ type: 'meta', name: file.name, size: file.size, mime: file.type }
```

4. The file is sliced into `64 * 1024` byte chunks.
5. Each chunk is converted to an `ArrayBuffer` and sent on the data channel.
6. The sender watches `RTCDataChannel.bufferedAmount` to avoid filling the browser buffer too aggressively.
7. Progress is calculated from `offset / file.size`.
8. When all chunks are sent, the sender sends:

```ts
{ type: 'eof' }
```

On the receiver side:

1. The receiver reads the `meta` message and prepares storage.
2. If Origin Private File System is available, incoming chunks are streamed into browser storage.
3. If OPFS is unavailable, chunks are stored in memory.
4. On `eof`, the receiver creates a `Blob` URL.
5. `Room.tsx` adds the received file to the download list.

## Cancel Transfer Logic

Cancel support is implemented with a small control message over the same WebRTC data channel.

When a user clicks **Cancel Transfer**:

1. `Room.tsx` calls `P2PClient.cancelTransfer()`.
2. The current transfer is marked as canceled locally.
3. The sender loop stops before sending more chunks.
4. A cancel message is sent to the peer:

```ts
{ type: 'cancel' }
```

5. The receiver cleans up partial data and updates the UI to `canceled`.
6. Both users remain in the room and can start another transfer.

If a user leaves the room during an active transfer, `Room.tsx` cancels the transfer before leaving. If the peer disappears unexpectedly, the remaining user sees an error instead of a silent failure.

## Source Structure

```text
.
├── server.ts                 # Express + Socket.IO signaling server
├── src
│   ├── App.tsx               # App shell and room state
│   ├── components
│   │   ├── Home.tsx          # Create/join room UI
│   │   └── Room.tsx          # Room UI, transfer progress, cancel action
│   ├── lib
│   │   ├── p2p.ts            # WebRTC connection and file transfer logic
│   │   └── utils.ts          # Shared UI helpers
│   ├── index.css             # Global styles
│   └── main.tsx              # React entry point
├── vite.config.ts
├── package.json
└── pnpm-lock.yaml
```

## Run Locally

Install dependencies:

```bash
pnpm install
```

Run the development server:

```bash
pnpm dev
```

Open:

```text
http://localhost:3000
```

Build for production:

```bash
pnpm build
```

Run the production build:

```bash
pnpm start
```

## Docker

Build the image:

```bash
docker build -t localdrop .
```

Run the container:

```bash
docker run --rm -p 3000:3000 localdrop
```

Open:

```text
http://localhost:3000
```

## Important Notes

- The room server must be reachable by both users.
- WebRTC works best when both browsers can establish a direct network path.
- The current ICE config uses a public Google STUN server.
- For stricter networks, a TURN server may be needed.
- Files are transferred between browsers, not through Express or Socket.IO.

## Scripts

```bash
pnpm dev      # start local dev server
pnpm build    # build frontend and bundled server
pnpm start    # run production server from dist
pnpm lint     # run TypeScript checks
pnpm clean    # remove generated build output
```
