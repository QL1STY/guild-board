# WinterLights

The winter lights across the top of the page, for the season (18 December to 7 January): a cable draped from hook to hook, a glass bulb in a socket hanging under it every few centimetres, each with a highlight and its own glow, breathing slowly and never off. It is the app's own drawing (web/src/sky/WinterLights.tsx) in the palette the app gives a theme (web/src/sky/sky.ts, `winterPalette`).

## Use

- `theme`: whose palette to hang. Classic (gold, red, green, blue) on the warm themes; frost (warm white, ice, lavender, sky) on Anastasya and Anastasya night, Mist and Mondstadt; frost with crimson on Snezhnaya and Snezhnaya night. Without it, the page's own `data-theme`.
- Put it first in a box with the page's room round it, 16 pixels above and 20 at the sides, as the Board's top is: it takes no height of its own and reaches back over that room, from edge to edge. The plate and the Edit button hang in front of the cable.

## Motion

The glows breathe on a few slow rhythms (opacity only). Under reduced motion they rest at their brightest and stay still.

## Don't

- Never off and on like a blinking sign, never a running chase: they breathe.
- Never over the game's overlay.
