# MagiCo

<img src="public/assets/logo.webp" alt="MagiCo, Magic Company" width="480" />

A co-op game for one to four wizards, in the browser. Mix up to three elements into a spell, and mind your friends:
every spell hits everyone it touches, you included.

- **Play:** protect the cauldron through five waves of monsters. The last one brings Grumblestump.
- **Campaign:** travel through ten lands. Beat the wizard of each, and their element is yours for good.

Built in one week by the [Colyseus](https://colyseus.io) community. People asked for features on Discord, anyone could
vote them down, and Valeryia, the Colyseus bot, built the rest.

- `GAME.md`: what the game is, with every rule and number
- `LOG.md`: what was built, and who asked for it
- `CREDITS.md`: art and sound made by others

## Controls

| | Keyboard and mouse | Touch |
|---|---|---|
| Move | WASD or arrows | left thumb |
| Add an element | Q E R F X C V, later T G Z (or the number keys) | its button |
| Cast | left click | tap Cast, or drag it to aim |
| Cast on yourself | right click | Self |
| Drop the mix | Space | × |
| Book of grand spells | B | the star |
| Items | I | your level |
| Zoom | mouse wheel | |
| Sound | M | the button at the top |

## Run it

Needs Node.js 22 or newer and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm start      # http://localhost:5173, open two tabs to play with yourself
pnpm typecheck
pnpm test
pnpm smoke      # two real browsers against the production build, needs Chrome
```

`src/rooms/` is the server, made with Colyseus. `src/client/` is the browser, drawn with PixiJS 3D. `src/shared/` has the
rules, and runs on both. The scripts that made the models, sounds, logo and cover are in `scripts/`.

Wizards, items and unlocked elements are saved for everyone, guests too. Players can sign in with Discord to keep them
(`src/accounts.ts`), which only works in the published game.

Every push to `main` that passes the checks deploys the server to
`demos.colyseus.cloud/<this repo's name>` and the client to the game's page on `colyseus.itch.io`.
