# Tessell — playtest alpha

Static ES-module website. Original (square block) and Hive (hex flower), 144 tiles each, reversible procedural art, solo solver, private Firebase rooms, SVG gallery.

## Local test
Run `python3 -m http.server 8000` in this directory and visit http://localhost:8000. Solo works without Firebase. Run `node test.js` for engine checks.

## GitHub Pages
1. Create a public repository named tessell. Upload the contents of this folder to its root (not the enclosing folder).
2. In Settings > Pages choose Deploy from a branch, main, / (root).
3. Open https://YOUR_USERNAME.github.io/tessell/.

## Multiplayer
1. Create a Firebase project at https://console.firebase.google.com/ and register a Web app.
2. Enable Authentication > Sign-in method > Anonymous. Add YOUR_USERNAME.github.io to authorized domains if needed.
3. Create a Realtime Database. Copy its URL and the web app configuration into firebase-config.js. Do not use service-account keys.
4. Paste database.rules.json into the Realtime Database Rules tab and publish.
5. Commit firebase-config.js. Create a room and share its invite link. Friends choose a face and nickname before joining. Host starts the round.

WARNING: these are deliberately permissive friend-only alpha rules. Authenticated users who know a room code can read it, and members can modify shared state. The UI hides other artwork but the database does not. Do not use for public competitive play or sensitive data. Use a separate disposable Firebase project and delete test rooms after use. No automatic room cleanup or robust reconnect/host migration. Multiplayer has not been tested against a live Firebase project.

## Controls
Click a rack tile then a cell; select placed tiles to move or rotate. Click empty rack area to remove a selected tile. Drag placed tiles to empty cells. R rotates. Zoom out for larger mosaics. Guides display edge letters and unsupported tiles. Solo Solve is a bounded search, not a proof of impossibility.

## Scope
Procedural geometric artwork is provisional, not finished Escher-style illustration. SVG export only. No analytics dashboard, pan, public matchmaking or anti-cheat yet. Engine tests cover inventory and sampled opening solutions; browser interaction and live multiplayer need testing.

## Alpha 0.2 room lifecycle (supersedes earlier lifecycle warning)
- Explicit Leave removes your membership; the last explicit exit deletes the room and expiry index. Leaving a running game returns allocated tiles to the bag; one remaining player wins.
- Browser disconnect removes presence, not membership. Rejoin with the same browser identity and room code, or Resume saved room. Local board recovery uses browser storage. Host migration is automatic among connected members (heartbeat about four seconds). Offline lobby members are removed when starting a round.
- Host can Play again from the gallery. Connected host checks a 30-minute round limit. Abandoned rooms expire after approximately 24 hours; creating another room triggers bounded cleanup of expired rooms. This is opportunistic, not scheduled; no visitors means no cleanup. A room with a disconnected member can remain until expiry.
- Optional anonymous session stats download is local only, not uploaded. No persistent analytics dashboard. Stats are approximate and reset on refresh.
- Security: nonmembers cannot modify live room state; join requests are separate and admitted by the host. Authenticated users with a room code can still read it; members remain trusted and can modify shared state. This is not anti-cheat or production security.
- Publish the UPDATED database.rules.json in Firebase before testing. Test two separate browsers/profiles: create/join, start, simultaneous TESSELL, SHIFT, refresh/resume, host disconnect, Play again, explicit exits, and inspect room deletion in Firebase console. Live Firebase and browser lifecycle behavior have not been integration-tested here.
