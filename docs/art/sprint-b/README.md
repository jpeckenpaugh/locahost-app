# Jetyum · Sprite workshop B

Open workshop.html in a browser. Everything is embedded. Choose a direction or use Auto rotate, then use the pose menu to inspect the walk. The button below each character opens its complete sheet.

The sheets directory contains ten transparent 384 × 1024 RGBA PNGs. Each cell is 128 × 128. Rows run clockwise from north through northeast, east, southeast, south, southwest, west and northwest. Columns are idle, left step and right step. The preview uses a screen-relative compass, with south facing the camera. The nominal ground pivot is (87, 110) to leave room for the staves, bows and capes. Check that offset against the in-game tile anchor and test diagonal orientation before importing. Silhouettes, hair and gear are modeled in 3D. Weapons and colors are baked into these concept sprites.

To regenerate in the project workspace, run `node render.cjs` and `python3 review.py` here. The renderer uses the sibling Jetyum checkout for PNG encoding. The review script uses Pillow and macOS Georgia Bold and Arial Bold. It validates the sheet dimensions, transparency margins and uniqueness of all 240 frames. Neither script edits game files.
