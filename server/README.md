# Notexa collaboration and voice

## Current scope

This adds authenticated workspaces, invite codes and member roles, saved workspace documents, and workspace/document voice rooms. The document editor is a basic shared record editor with explicit Save; it is not a live collaborative editor yet. Workspace membership is the authorization boundary for documents and voice rooms. Owners create workspaces; invite-code joiners are members. Only members can view/edit documents or join voice rooms. The app does not yet support per-document sharing rules.

Voice uses a small peer-to-peer WebRTC mesh (maximum 8 live participants per room). Microphone starts muted. Audio tracks are real browser captures and are never simulated. Socket.IO provides membership-checked signaling. STUN is configured by default; TURN credentials are loaded from server environment variables. For production or larger groups, configure a TURN server and plan migration to LiveKit/SFU.

## Install and configure

Requires Node.js 20+ and MongoDB 6+ local or Atlas.

```powershell
cd server
npm install
Copy-Item .env.example .env
```

Install the frontend at repository root with `npm install`. Current required real-time packages are `socket.io` 4.8.1 in `server` and `socket.io-client` 4.8.1 at the root. The package registry was unavailable during implementation (`ENOTFOUND`); if install has not updated the manifests, run:

```powershell
npm install socket.io-client@4.8.1 --save-exact
cd server
npm install socket.io@4.8.1 --save-exact
```

Edit `server/.env`: set MongoDB URI and distinct random JWT secrets of at least 32 characters. For local voice rooms use `CLIENT_ORIGIN=http://localhost:5173`, `COOKIE_SECURE=false`, and `COOKIE_SAME_SITE=strict`. Optional TURN settings:

```text
TURN_URLS=turn:turn.example.com:3478,turns:turn.example.com:5349
TURN_USERNAME=...
TURN_CREDENTIAL=...
```

Set TURN values only on the server. The ICE endpoint returns TURN credentials to authenticated clients for WebRTC use; use short-lived TURN credentials in production.

## Run

Start MongoDB (or verify your configured Atlas database is reachable), then start the backend in one terminal:

```powershell
cd server
npm run dev
```

In another terminal at the project root:

```powershell
npm run dev
```

Open the app on `http://localhost:5173`, sign in, choose **Voice channels**, create a workspace, and share its invite code with another signed-in browser. Create/open a document, create a room, then click Join and grant microphone access. Use Save to persist document text. HTTPS is required for microphone APIs outside localhost.

The Vite development server proxies `/api` and Socket.IO websocket traffic to `http://127.0.0.1:4000` by default. Override this with `VITE_PROXY_TARGET` in the root `.env` if your backend listens elsewhere. Wait for both “MongoDB connected successfully” and “Notexa API listening” before using the frontend. If the backend cannot connect to MongoDB (for example, Atlas reports `querySrv ETIMEOUT`), it exits before opening port 4000; Vite then reports websocket `ECONNRESET` or `ECONNREFUSED`. Check the database hostname, DNS/network access, Atlas IP access list, and credentials, or use a reachable local MongoDB, then restart the backend. The proxy error is a symptom of the backend being unavailable.

## Deploy to Render for multi-device voice

The repository includes `render.yaml` for a single Render web service. It builds the React client and serves it from the same origin as Express and Socket.IO, so all laptops use the same app, API, auth cookies, and signaling server. In Render, create a Blueprint from this repository and supply `MONGO_URI` for a reachable MongoDB database. If the Render service has a different name, update `CLIENT_ORIGIN` in the Blueprint to that service's `https://<service-name>.onrender.com` URL. The generated JWT secrets are set by Render.

For reliable calls between different networks, configure a TURN relay and set `TURN_URLS`, `TURN_USERNAME`, and `TURN_CREDENTIAL` in the Render service environment. Use the TURN provider's secure credential mechanism (prefer time-limited credentials), then redeploy. The app includes Google's public STUN server as a fallback, but STUN cannot relay media through every router/firewall; Render does not provide a TURN relay. Both users should then open the same Render URL, sign in to accounts in the same workspace, and join the same voice room. Browser microphone permission is required. If the service is sleeping or restarting, the first request may take time and active calls disconnect.

## APIs

- `GET/POST /api/v1/workspaces` — list/create workspaces.
- `POST /api/v1/workspaces/join` — join with `{ "inviteCode": "..." }`.
- `GET /api/v1/workspaces/:workspaceId/members` — members and roles.
- `GET/POST /api/v1/workspaces/:workspaceId/documents` — list/create documents.
- `GET/PUT /api/v1/workspaces/documents/:documentId` — open/save document.
- `GET /api/v1/voice/workspaces/:workspaceId/channels` and `POST /api/v1/voice/channels` — list/create workspace rooms.
- `POST /api/v1/voice/documents/:documentId/channel` — get/create the document-linked room.
- Socket events: `voice:join`, `voice:leave`, `voice:mic`, `voice:speaking`, `voice:request-peers`, `voice:peer-list`, `voice:participant-joined`, `voice:participant-left`, `voice:offer`, `voice:answer`, and `voice:ice`.

Mutating HTTP requests retain the existing CSRF double-submit requirement. Socket.IO authenticates with the HttpOnly access cookie and independently verifies workspace membership on room join. Signaling only forwards to a socket in the same authorized voice room. Events are rate limited; rooms cap at eight peers. Temporary peer connections remain in memory, while VoiceSession stores join/leave/mute and socket ID for cleanup.

## Testing

Run `npm test` from `server` for API tests. Run `npm run lint` and `npm run build` at the root. For manual audio tests, use three separate browser profiles/accounts in the same workspace, join the same channel, verify live participant/mute updates, then disconnect one profile. Automated multi-browser audio, network-failure recovery, and end-to-end 3-user media verification have not been completed.

## Limitations

- The current editor saves whole documents explicitly; simultaneous edits can overwrite each other. No CRDT/operational transform exists yet.
- Anyone with a workspace invite code can join that workspace; add invite rotation/expiration and owner controls before production.
- Mesh voice works best for small rooms. TURN is required for some NAT/firewall situations; no SFU is included.
- Socket.IO connections require the backend to remain running and connected to MongoDB.
