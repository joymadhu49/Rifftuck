# Rifftuck for Instagram

Rifftuck is a desktop Chrome extension for finding the music credited on Instagram posts and Reels. It has no build step and no backend.

## Install

1. Open `chrome://extensions` in Chrome and turn on **Developer mode**.
2. Clone this repository, click **Load unpacked** and select its `extension` folder. If using `Rifftuck.zip` from [Releases](https://github.com/joymadhu49/Rifftuck/releases/latest), extract it and select the folder containing `manifest.json`.
3. Refresh Instagram. Optionally pin Rifftuck in Chrome for quick access to bookmarks from any tab.

Keep the extension folder where it is after loading it. For updates, reload the extension in Chrome, then refresh Instagram.

## While scrolling

* The panel follows the visible Instagram music credit. Select **Open in Spotify** for search results. With a connected account, choose the exact recording to open its Spotify track page. Start playback in Spotify.
* The bookmark icon keeps a song on this device. Use the library icon to see your bookmarks. Select a song there to open it or add it to a playlist. Up to 500 unique credits are kept until removed or the extension is uninstalled.
* Select the down chevron to keep only the small disc and song name visible. Click the disc to expand again. On small screens the panel starts compact. Use settings to switch sides.
* If Instagram shows only **Original audio**, use **Find song** to type a song title or artist. The pencil edits a search. Rifftuck reads visible text, so it cannot identify uncredited music from sound. Some localized credits and Instagram layout changes may require manual search.
* Messages and account pages are not scanned for songs. The extension does not modify Instagram playback.

## Use your existing Spotify login

Sign in to [Spotify web](https://open.spotify.com/) in the same Chrome profile you use for Instagram. You do not need to register an app or enter credentials in Rifftuck.

* **Open in Spotify** opens a search. Press Play on the recording you want.
* **Add to playlist** opens the web player's Songs results. When an exact title and artist are visible, Rifftuck opens the song's More options menu. Choose **Add to playlist** in Spotify to finish. If the menu does not appear, open the three dots beside your chosen song.
* The extension leaves Spotify's own sign in, playback, playlist selection and confirmation controls to you.

## Optional playlist controls inside Rifftuck

Spotify search and local bookmarks need no developer setup. For direct playlist saves, [Spotify's Personal tier](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers) requires Premium for the app owner.

1. Open Rifftuck settings with the sliders icon and expand **Optional playlist controls inside Rifftuck**. Follow the link to the [Spotify developer dashboard](https://developer.spotify.com/dashboard) and create an app with Web API access.
2. Copy the redirect URI shown in Rifftuck into the Spotify app settings and save it. This build uses `https://jhjnbipamnhihkjemeeefkndhdmlkgdf.chromiumapp.org/spotify`.
3. Paste the app's Client ID in Rifftuck. Never paste a client secret. Select **Connect Spotify** and authorize the account.
4. Choose **Add to playlist**, confirm the recording, then select one of your own playlists or **New playlist**. Selecting a playlist immediately adds that recording. New playlists are private. Spotify can accept duplicates, so check the playlist before repeating a save.
5. Disconnect from settings to erase the local tokens. You can also revoke the authorization through [Spotify account apps](https://www.spotify.com/account/apps/).

## Privacy and permissions

The Instagram script looks for music credits. A second script runs on Spotify search pages. It only inspects track rows for a one time playlist request from Rifftuck in the specific tab it opened. It cannot select a playlist or save a track. It does not read cookies or account credentials. No microphone, audio capture, analytics, history collection or remote script loading. Opening a search sends the chosen query to Spotify. Connected search and playlist actions use Spotify's Web API. Tokens and bookmarks are kept in Chrome local extension storage restricted to trusted extension contexts. Tokens are not encrypted by the extension. Do not share your browser profile.

The identity permission supports [authorization with PKCE](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow). Spotify permissions cover reading private playlists and editing public and private playlists. The manifest contains only a public key to keep the redirect URI stable across unpacked installs.

## Development

Use Node 22 or later and pnpm. The shipped extension already includes all required assets. Run `pnpm install --frozen-lockfile` and `pnpm exec playwright install chromium`, then `pnpm test`. To use another Chrome for Testing binary, set `CHROME_BIN`. Tests use clean profiles, synthetic Instagram pages and simulated Spotify responses. No account is required. The test suite writes previews into `dist`.

For an optional logged out check, run `node scripts/public-check.mjs REEL_ID` with a public Instagram Reel ID. The script opens the public page in a disposable profile and writes a screenshot under `dist`. Instagram may present a login prompt or change its markup.

Run `node scripts/assets.mjs` to regenerate icon data and the bundled font. Run `pnpm zip` to create and verify `dist/Rifftuck.zip`. Only the contents of `extension` ship. Local design drafts and test screenshots are excluded.

Rifftuck is independent of Instagram and Spotify. Interface icons come from Lucide and Simple Icons. DM Sans is bundled locally. Licenses are in `extension/assets`.
