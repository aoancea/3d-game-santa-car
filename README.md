# Twelve Before Midnight

A small browser game made with Three.js. You are Santa in a snowy mountain village at night, with twelve presents to deliver. Twelve houses are still dark. Visit each one to light it up before the church bell strikes midnight.

Choose how to travel in the menu, or press `V` at any moment to switch:

- **Car:** a little red 1960s car with the presents on the roof.
- **On foot:** Santa with his sack and a lantern. He walks, runs and jumps, and can cut through the gardens.
- **Sleigh:** four reindeer, with Rudolf and his red nose in front. It flies over the roofs, and the presents drop down the chimneys.

The other houses are already dressed in Christmas lights, and eight groups of carol singers stand around the village. They turn to watch Santa pass, and the children wave. Try the horn.

[![Gameplay preview](docs/gameplay.webp)](https://github.com/aoancea/3d-game-santa-car/raw/main/docs/gameplay.mp4)

▶ **[Watch the one-minute video with sound](https://github.com/aoancea/3d-game-santa-car/raw/main/docs/gameplay.mp4)**

![The red car on the village street](docs/screenshot.jpg)

## Download and play (Windows, nothing to install)

1. Download **`TwelveBeforeMidnight-v…-windows-x64.zip`** from the [latest release](https://github.com/aoancea/3d-game-santa-car/releases/latest).
2. Right-click the zip and choose **Extract All**.
3. Open the extracted `TwelveBeforeMidnight` folder and double-click **`TwelveBeforeMidnight.exe`**.

The game isn't code-signed, so Windows may show *"Windows protected your PC"*. Click **More info → Run anyway**.
It opens in full screen. `F`, `F11` or `Alt+Enter` turns that off and on, and the game remembers your choice.

On any other system, download `Twelve-Before-Midnight.html` from the same page and open it in a browser. It is one self-contained file and works offline.

## Controls

| Key | Action |
|---|---|
| WASD or arrows | drive, walk or fly |
| V, or 1 / 2 / 3 | switch between car, on foot and sleigh |
| Space | handbrake in the car, jump on foot, go up in the sleigh |
| Q | come down in the sleigh |
| C / B | change camera / look back |
| Drag | look around |
| H / M | horn, or "ho ho ho" / sound on or off |
| R | back to the nearest road |
| F, F11 or Alt+Enter | full screen on or off |
| Esc or P | pause menu |

A dedicated graphics card is recommended. If it runs slowly, pause and lower the detail level.

## Develop

```
npm install
npm run dev          # http://localhost:5173
npm run build        # writes dist/
npm run package:win  # builds the Windows zip in release/
```

`node tools/build-car.mjs` regenerates the car model, `assets/car.bin`.

`node tools/media/record.mjs` renders the promo video, widescreen and vertical. It needs Chrome and [ffmpeg](https://ffmpeg.org) (set `FFMPEG` to its path).

To make a release, raise `version` in `package.json` and push a matching tag such as `v1.0.1`. GitHub Actions builds the Windows zip and publishes it.

## Credits

- [Three.js](https://threejs.org), MIT license
- [Electron](https://www.electronjs.org) for the Windows app
- Textures from [Poly Haven](https://polyhaven.com), CC0
- Carols, all in the public domain: *O, ce veste minunată* (Romanian traditional), *O, brad frumos* (*O Tannenbaum*, German folk melody), *Clopoței* (*Jingle Bells*, J. L. Pierpont, 1857) and *Noapte de vis* (*Stille Nacht*, F. X. Gruber, 1818). The choir is synthesised by the game, with no recordings.
- Fonts Alegreya Sans and Grenze Gotisch, SIL Open Font License (texts in `assets/fonts`)

The game's own code is under the Apache License 2.0.
