# DECA Arena

Double-click **Start DECA Arena.cmd** on Windows, or run `python arena_server.py --open`. The game opens at http://127.0.0.1:8732. Open a second browser tab from the invite link to join as another player.

For public multiplayer, run one persistent instance of `python arena_server.py` on an HTTPS-enabled Python host with this repository's catalog. Set `ARENA_HOST=0.0.0.0` and use the host-provided `PORT`. Rooms live in memory and expire after play or when the server restarts. The server also serves the game interface directly.

For a GitHub Pages frontend, enter the backend HTTPS origin in `arena/config.js` and publish `index.html` and the `arena/` folder together. The clients send room requests directly to that backend. Invite links use the Pages site address. Opening the static files alone does not start a game server.

Run `python tests/test_arena.py` to verify the multiplayer API.
To use the included Pages workflow, select GitHub Actions as the repository's Pages publishing source and run **Publish DECA Arena** with the HTTPS server origin. The workflow configures the frontend for that deployment.
