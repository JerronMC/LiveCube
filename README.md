# Live Cube
Made by Ron

A camera app that scans your Rubik's cube, shows a synced 3D copy and guides you to solve it.

## Build the APK
1. Create a new GitHub repository.
2. Upload **everything inside this folder** (not the folder itself), including `.github/workflows/build-apk.yml`.
   If `.github` does not upload, use *Add file > Create new file*, type `.github/workflows/build-apk.yml` and paste its contents.
3. Open the **Actions** tab, wait for **Build APK** to finish (or press *Run workflow*).
4. Open the finished run, download **LiveCube-apk**, unzip it and install `LiveCube.apk`
   (allow "install unknown apps").

Each build is signed with a new debug key, so uninstall the old version before installing a new one.

## How to use
Use the back camera and point it at the side of the cube facing you. Good, even light helps a lot.

1. Show the front side.
2. Turn the cube left 3 times (right, back, left sides).
3. Turn left once more (front again).
4. Tip the top toward the camera.
5. Tip it the other way twice (bottom).

If a colour is wrong, tap **Edit** and tap the sticker.
Tap **Solve** and follow the arrows. **Demo** tries the app without a cube.

## What the camera can and cannot see
It only sees the side in front of it:
- Turns of the back layer can't be seen. Tap **Done** while solving, or show another side.
- A front-layer turn (F / F') looks like tilting the whole cube. While solving it is accepted
  automatically; otherwise tap the **That was F** button.
- Turn one layer at a time and pause briefly after each turn.

The **Scramble** line is a move sequence that produces your cube from a solved one.
It may differ from the moves you actually used.
With the front (selfie) camera, "left/right" and the move letters are from the camera's point of view.
