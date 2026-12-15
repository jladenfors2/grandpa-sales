# Antikrundan

A Claude app for appraising and selling old things and antiques. It runs inside Claude (claude.ai or the Claude app) as an artifact, so it needs no hosting, database or API key.

`index.html` is the whole app. It is published as the artifact "Antikrundan"; this file is its source.

## What it does

- Photograph an item (or several). Claude identifies it, writes a detailed description, estimates a Tradera price in SEK and drafts a short listing, all in Swedish.
- "Snabbvärdera": take a photo with the phone and get a fast first estimate (name, price range, whether it is worth selling) in a few seconds, then the next. Nothing is saved unless you press save, which starts the full appraisal. Artifact pages may not open the camera stream, so this is one photo at a time rather than live video.
- An auction-style photo: the item cut out, reflections toned down, colour and sharpness improved, centred on white with a soft shadow. Made after each appraisal, or from any photo with "Gör auktionsbild av den här bilden". "Spara bild" downloads it. The originals are kept.
- Edit the listing text, save it or copy it.
- With the Tradera connector added in Claude, create an unpublished draft on Tradera. Add the photos and publish it yourself on tradera.com.
- "Synka med Tradera" matches your Tradera listings and sales to the items.
- The overview shows every item with its estimated value and status.

## How it works

The page uses Claude's artifact capabilities:

- `db`: items and settings, one document per item in `items/`.
- `assets`: the photos, resized to at most 1600 px.
- `sample` (with images): the appraisal, on the viewer's own Claude account.
- `downloads`: "Spara bild" for the auction photo.
- `mcp`: the viewer's Tradera connector (`https://mcp.tradera.com/`, named "Tradera"). The page reads each tool's input schema at run time and lets Claude fill it in. A draft is only created on a button press, at most once per press.

For the auction photo Claude returns where the item and any reflections are in the best photo (a box, an outline and glare boxes). The page then does the image work itself: OpenCV.js (`@techstark/opencv-js` from jsDelivr, about 11 MB, loaded on first use) runs GrabCut to cut the item out and inpaints the reflections; white balance, levels and sharpening are plain canvas code. If OpenCV can't load, it falls back to Claude's outline. This is classical image processing, not generative: busy backgrounds can cut imperfectly, and reflections are toned down rather than repainted.

Appraisals run while the page is open. Tradera drafts can't include photos passed from the page, so photos are added on tradera.com.

The earlier Next.js web app is in the git history (last commit before its removal: 4e912ae).
