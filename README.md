# Merry Christmas, My Love – Romantic 3D Tree

A cinematic, realistic 3D Christmas scene made with Three.js.

## How to open
1. Unzip the folder.
2. Double-click `index.html`. It opens in Chrome, Edge, Firefox or Safari. Nothing to install.
   Works fully offline.

## What you'll see
- A cinematic camera flies toward a realistic fir tree made of thousands of needle sprigs.
- Hundreds of warm fairy lights switch on from bottom to top, glowing softly.
- A glowing rose-gold heart beats on top of the tree. Red, rose-gold and heart ornaments reflect the light.
- Little pink hearts float up into the night sky.
- Wrapped gifts under the tree, a snowy ground with glittering crystals and soft shadows.
- A heart of flickering candles on the snow around the tree, filled with rose petals.
- Dreamy pink and gold bokeh lights, a starry sky, a moon and gently falling snow.
- Love letters: envelopes with red wax-heart seals hang all around the tree. Turn the tree to find them.

## Interaction
- **Drag** to look around the tree, **scroll** to zoom.
- **Tap an envelope** to open it: the seal pops, the flap opens and a letter slides out with a message.
  The counter at the top right shows how many letters you've found. After the last one, a final surprise appears.
- **Tap anywhere else** to make a wish: a heart of sparks bursts from the top, with a soft harp sound.
- **♪ Play our song** plays an original romantic music-box waltz.

## Use your own song
Put any song you own in this folder and name it `music.mp3`.
The button will then play your song instead of the built-in melody.

## Customize
- Letters: edit `messages.js`. Each line is one envelope on the tree (add or remove lines to change how many).
  You can also change the greeting ("My Love,"), the signature and the final message there.
- Title: edit `window.TITLE` at the top of `messages.js`.
- `src/main.js` is the readable source of `app.js` (rebuild with esbuild if you change it).
