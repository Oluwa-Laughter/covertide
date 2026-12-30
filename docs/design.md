# Design

## The idea

Water is the balance. The tide drops when money runs low and a refill lifts it. The public only ever sees the surface,
which looks the same either way.

**Signature moment:** on the landing page the screen splits as you scroll. The family side rises. The public side stays
the same calm surface. Everything around it is quiet.

**Direction:** light and warm above the water, dark and deep below it. The landing page starts light and scrolls down
into the deep, where the private part is explained. The app itself is light.

## Logo

A C that is also a breaking wave, curling over a small light. Cover, tide and the person being protected.
Files are in `brand/`. Clear space is the width of the light. Smallest size is 16px. Never recolour, outline or
tilt it. The dark logo disappears on dark backgrounds, so use `*-on-dark.svg` there, and `banner.svg` or `social.png`
anywhere we do not control the background, such as GitHub and X.

## Colour

| Name | Hex | Use |
| --- | --- | --- |
| Foam | `#F1F7F4` | Page background |
| Deep | `#06303A` | Text, dark sections |
| Tide | `#0A7468` | Buttons, links, water |
| Lamp | `#FFC34D` | The person, the light, one highlight per screen. Never text on light |
| Slate | `#46626A` | Secondary text on light |
| Mist | `#A9C4C2` | Secondary text on dark |
| Shallow | `#8CC9BC` | The far layer of water. Never text |
| Ember | `#B3372B` | Errors and money at risk |

All text pairs here pass 4.5:1 contrast.

## Type

Gabarito for headings and amounts, Figtree for everything else. Both are open fonts. Sentence case everywhere.

## Motion

- **Landing:** GSAP with ScrollTrigger, plus Lenis. One signature scene, done properly.
- **App:** Motion, 150 to 250 ms, except the tide, which takes about a second to rise or fall with a balance. Movement must explain a change: refill, hide, reveal, sent.
- Animate transform and opacity. Pause anything off screen. Target 60 fps on a mid-range Android phone.
- `prefers-reduced-motion` gets a still version that tells the same story.
- Never animate in a way that suggests a refill on a public view.

## Avoid

Neon on black, padlocks, hex rain, glass cards, gradients on text, and a fade-up on every section.

## References

family.co for warmth and transaction states. jeton.com for scale and scroll. Learn from them, do not copy them.
