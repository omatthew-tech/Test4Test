# Test4Test — How it works

These three PNGs show the full tester landing page at the same scale. Each export is 2880 × 2542 pixels, rendered at 2×. The page uses the available height below the divider to balance the space above and below the steps.

The browser rendered the current page with temporary layout changes. The heading and step descriptions are identical across all three versions. The header and hero are unchanged. The layouts were checked at 2560 × 1271, 1440 × 900, and 390 × 844. No application code or visual baselines changed for these studies.

## 1. [Numbered cards](01-numbered-columns.png)

A pale background groups three left-aligned cards. The background change replaces the divider, and the footer returns to white. This layout uses the existing page assets.

## 2. [Photo and numbered list](02-photo-and-steps.png)

The photo occupies the left column and the steps align with the hero photo above. Fine horizontal rules separate the three steps. The built-in image generation tool created the desk photo with this prompt.

```text
Use case: photorealistic-natural
One landscape editorial photograph of a website tester's tools in morning light, 3:2 aspect ratio. A premium beautifully art-directed tabletop still life for a website about testing websites from home. A close, oblique overhead view looking down at a warm blonde oak desk next to a sunlit window. The hero object is a pair of realistic matte ivory over-ear wireless headphones, casually laid flat with padded ear cups facing up and the headband forming an arc, slightly right of center. Rest them partially across one neat, closed Aegean sky-blue cloth notebook with a matching elastic band, which is turned a few degrees. At upper left the pleasingly cropped front corner of an open aluminum laptop with an accurate black chiclet keyboard, in slight defocus, enters from the upper edge. A small white stoneware cup of black coffee at upper right. A few small green plant leaves from out of frame cast soft-edged dappled shadows diagonally across the table from the lower left. The headphones and notebook are entirely visible. Everything is comfortably spaced, tastefully asymmetrical and natural. Match a real home environment, balanced soft warm light, crisp materials with slight imperfections, a contemporary editorial lifestyle photograph shot on a full-frame camera, gentle falloff towards the corners. Composition should be quite simple and read clearly at small scale. No people, no hands, no legible text, no writing, no logo, no brands or watermark. No web UI, no type, no border. Just the standalone color photograph.
```

## 3. [Illustrated steps](03-illustrated-steps.png)

Three illustrations replace the numbered circles and dotted connectors. The built-in image generation tool created the illustrations with this prompt.

```text
Use case: illustration-story
Three beautiful small, bespoke editorial spot illustrations in a horizontal strip for a real website's three-step "How it works" section. Exactly three separate and equal-sized spot illustrations, centered precisely at 1/6, 1/2 and 5/6 of the canvas width. On PURE white background all the way to the edges. Aspect ratio of the whole image is 3:1 wide landscape. Each subject must be compact and centered in its own square third with white margins all around and blank space separating the three. Unified, polished, lighthearted flat vector editorial illustration for a friendly professional brand, similar to clever icon illustrations in a premium consumer banking app. Crisp, smooth consistent dark navy thin outlines with softly rounded corners, graphic blocks of rich Aegean blue (#007BAE), pale cornflower sky blue (#A0D7F4), ice blue (#E1F6FF), and white. Small firm blue offset shadows at the bottom of each object. High-end two-dimensional illustration with a touch of depth from overlapping shapes, simple and appealing. Slight human tilt to objects. A couple of drawn short emphasis lines. No gradients, fussy effects, dimensional plastic, glass, texture or shading.
LEFT THIRD: a small tilted browser sign-up window, light blue title bar and three dots, white canvas with a simple blue head and shoulders profile silhouette and two short horizontal lines. A prominent rich blue round badge with a white plus at lower right.
MIDDLE THIRD: an upright slightly angled paper checklist with two crisp bright-blue check marks next to short ruled lines, with a big bright blue wooden pencil resting diagonally across the lower right corner, sharpened pencil tip pointing down to the left.
RIGHT THIRD: a slightly tilted unlocked padlock with a rich blue rectangular body, simple white keyhole, open loop shackle and a couple of small pale blue coins stacked against its lower right corner. One upright coin has a simple dollar sign.
IMPORTANT: pure white outer background. No backdrop shapes behind the artwork. Three individual small illustrations of the same optical weight, clear open white gap between them, no connecting lines. Three motifs must be visible in full without cropping. No hands or characters, no arrows, NO captions, NO lettering, absolutely NO text or numbers. Do not draw a website layout or user interface, the output is just the three spot illustrations.
```
