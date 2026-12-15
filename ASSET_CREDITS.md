# Asset credits

| Asset | Source | Author | License | Local path | Modifications |
|---|---|---|---|---|---|
| Beaver model ("Beaver") | https://poly.pizza/m/fwtA7VLrXPr | Poly by Google | **CC-BY 3.0** (https://creativecommons.org/licenses/by/3.0/), attribution required | `public/assets/beaver.glb` | Not modified on disk. At runtime it is scaled, rotated side-on, its roughness raised (matte), and animated procedurally (hop, spin, work sway). |
| Nature Kit models: `tree_pineRoundA`, `tree_oak_fall`, `tree_fat_fall`, `plant_bush`, `plant_bushSmall`, `rock_smallA`, `flower_yellowA`, `flower_purpleA`, `flower_redA`, `grass_large`, `stump_old`, `mushroom_red`, `log_stack` | Kenney Nature Kit, https://kenney.nl/assets/nature-kit (copied from a vetted local copy) | Kenney (kenney.nl) | CC0 1.0 | `public/assets/nature/*.glb` | Not modified on disk. At runtime the mint `grass`, `leafs` and `leafsDark` materials are recoloured to muted greens. |
| Font: Fredoka | `@fontsource/fredoka` | Milena Brandão | SIL Open Font License 1.1 | npm dependency | None |

Everything else is procedural and made for this game: the river, banks, pens, sluice gates, logs and their bark textures (canvas-drawn), the SVG wood icons, the dam pieces, the particles and all sounds (Web Audio synthesis).

The beaver attribution also appears in `README.md` and in-game (bottom-right credit line).
