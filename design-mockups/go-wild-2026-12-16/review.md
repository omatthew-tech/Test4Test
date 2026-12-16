# Replacing “Go Wild” on the Test4Test homepage

**Choose the audience example.** The live [homepage](https://test4test.io/) already explains how to get feedback for free. At this point in the page, visitors need to know when it makes sense to pay. A shipping app aimed at merchants who print their own labels shows how specific the request can be.

## What the current section gets right

The pale blue background sets the section apart from the free options. Its rounded frame connects it to the hero. The visual link between the savanna and the animals is memorable.

The comparison puts the competing service first on a phone. Its claim about professional survey takers has no visible supporting source. Two animated scenes take up much of the space that could explain who finds the testers and what comes back. The Premium button suggests a trial, though the [homepage source](../../src/pages/HomePage.tsx) opens an email inquiry.

## Options

| Direction | Desktop | Mobile | Desktop in context | Mobile in context |
| --- | --- | --- | --- | --- |
| Audience example | [View](1-audience-1440.png) | [View](1-audience-390.png) | [View](1-audience-context-1440.png) | [View](1-audience-context-390.png) |
| Recruitment process | [View](2-process-1440.png) | [View](2-process-390.png) | [View](2-process-context-1440.png) | [View](2-process-context-390.png) |
| Sample feedback | [View](3-insight-1440.png) | [View](3-insight-390.png) | [View](3-insight-context-1440.png) | [View](3-insight-context-390.png) |

1. **Audience example.** Two concrete criteria show a founder how to describe a good fit. The blue background distinguishes the optional paid service from the free path below it. This uses the least vertical space on desktop.
2. **Recruitment process.** A visitor can see what they provide, what Test4Test does and what they receive. This works well for questions about logistics. The three-column composition repeats the earlier “How it works” section. The group sizes come from the [managed tester package specification](../../design-system/patterns/product-workflows.md#managed-tester-packages). Confirm availability before publishing.
3. **Sample feedback.** A shop owner asking about batch printing gives the reader a tangible design question to investigate. The example takes the most space on mobile. The portrait, waveform, time and quotation illustrate a hypothetical session. Use a consented example if presenting actual customer evidence.

The previews reuse the site’s Geist typography, Aegean action color, semantic spacing, Test4Test mark and large email button. Only the local mockup build changes the section. It keeps the existing email handler and surrounding homepage sections. The production app, shared system and screenshot baselines are unchanged.

## Observations

Measured on December 16, 2026. Live figures use the signed-out site. Concept figures use the local homepage with fixture data. Distances in CSS pixels are rounded and start at the section’s top edge.

| Section | Height at 1440 px | Height at 390 px | Email button starts at 390 px |
| --- | ---: | ---: | ---: |
| Current | 796 | 1,042 | 925 |
| Audience example | 478 | 640 | 280 |
| Recruitment process | 666 | 608 | 520 |
| Sample feedback | 653 | 833 | 328 |

These measurements describe layout. Conversion impact would require testing. A useful first check is to ask visitors what costs money, who will find the testers and what happens when they press the button.

## Preview assets

[Download all 12 mockup images](Test4Test-Premium-mockups.zip)

The layouts were rendered locally with the design system. Run `node design-mockups/go-wild-2026-12-16/render.mjs` from the repository root with the project’s Playwright Chromium installed to recreate the PNGs. The renderer checks overflow and action dimensions at 320, 390, 768, 1024 and 1440 px. It runs automated axe checks within each proposal at 390 × 844 and 1440 × 900.

The previews passed the isolated checks, including overflow checks with forced colors and enlarged root text. Formatting, lint and TypeScript passed. The repository fast check stopped at the expired `supabase-transactional-email-functions` exception. The unchanged homepage passed the automated accessibility scan. Three further route checks timed out loading the local page before their assertions ran.

The built-in image generation tool created the [fictional shop owner portraits](owners.png) and [process illustrations](process.png). The portraits do not depict verified participants.

<details>
<summary>Image prompts</summary>

### Portraits

```text
Use case: photorealistic-natural. A single square editorial contact sheet to supply four documentary photos for a professional user-research website. Make one square 2 by 2 grid of four equally sized square photos, edge to edge with absolutely no margins or gutters or borders. Photo boundaries at precisely 50 percent of the image width and height. No graphic design, text, watermark, logos or captions anywhere. Each picture is a candid portrait of a DIFFERENT adult independent online shop owner in their own small studio, each actually fulfilling orders. Modern small business editorial photography, subtle warm natural daylight, true to life, sharp with some background detail, real skin with character, authentic and relaxed rather than posed advertising. Understated palette of kraft brown, soft sea blue, pale off-white. Each face near center in its quadrant, keep hair in frame. Top left: tight head and shoulders portrait of a Black man in his mid thirties with short curly hair and neatly trimmed beard, blue chambray shirt, small screenprinting studio behind, slight smile, looking to his left. Top right: tight shoulder portrait of a light-skinned 40 year old woman with red hair tied up and freckles and a denim apron, looking into camera, calm smile, ceramics on shelves. Bottom left: tight head and shoulders portrait of an Asian man in his early 50s with round spectacles and graying black hair in a green overshirt with bicycle parts shelves in background. Bottom right: a wider candid waist-up shot of a woman of South Asian heritage in her early thirties with wavy dark hair tied back in loose bun, natural cotton ivory T-shirt under a French blue work apron packing web orders, looking down at the laptop in front of her with a small thoughtful smile. She is at her packaging table between a silver laptop at the left and a small open kraft cardboard shipping carton at the right. Cozy natural window light coming in from the left in an airy sunlit workshop with a few stacked brown parcels on shelf in background. Face and laptop and box all within central horizontal 70 percent band of this lower right photo. Exactly four edge-to-edge photos.
```

### Process illustrations

```text
Use case: illustration-story. A single very wide horizontal triptych on solid pure white #FFFFFF for a premium website explaining human recruitment for user testing. Create a continuous editorial pen-and-ink illustration with three SEPARATE modest-sized, evenly spaced vignettes across one row. Aim for 3:1 canvas ratio. Each third of the canvas contains one standalone illustration within the central 75 percent of that third, surrounded on all sides by pure white space. No dividers, no connecting lines between vignettes. Match the three vignettes in scale and line weight. Highly crafted minimal print illustration, delicate confident hand-inked contours in dark ink blue #02547F with clean flat shapes of French blue #007BAE and very pale sky blue #E1F6FF, plenty of white, very sparse fine hatching in small areas only. Strict blue monochrome palette. Friendly, intelligent, sophisticated journalistic spot art with natural human proportions. Left vignette: close view of a small stack of paper with a simple head-and-shoulders profile drawing of a person and three little horizontal rules on the top sheet, with an oversized sharpened blue wooden pencil diagonally to its right, a few tiny ink marks near the pencil point. Middle vignette: three distinct sketch portraits of real people in a loose cluster, one with glasses, one with an afro, and a woman with a bun. A blue-handled magnifying glass circles the central portrait. Right vignette: a crisp desktop computer monitor with a large blue triangular play symbol on the white screen and a slim message bubble containing a blue audio waveform overlapping the lower right. Each vignette must be a visually striking clean silhouette readable at small sizes in a horizontal process diagram, all with the same generous white breathing space. Do not include words, letters, numbers, page layout, captions, buttons, arrows, typography, texture on paper, shadows, gradients, 3D, cartoon eyes, clip art or surrounding borders.
```

</details>
