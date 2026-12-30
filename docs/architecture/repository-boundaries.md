# Registry discovery, verification and publication

Status: implemented

Source inventory observed at `125a62508d771a60e3a7e8b203c6aa74ffb63fd1`. This status describes existing source boundaries, not a new design approval, claim of correctness or qualification.

Discovery and build feed a separate verified publication batch; store layout and deploy validation are separate from discovery. Imported components retain independent qualification boundaries; scaffold presence is not executable delivery.

| Boundary | Existing owning source |
| --- | --- |
| Command and registry implementation | [bin](../../bin), [src](../../src) |
| Discovery configuration | [forks.json](../../forks.json) |
| Model and store | [kernel](../../kernel), [store](../../store) |
| Mirror and store verification | [src/batch.mjs](../../src/batch.mjs), [src/store.mjs](../../src/store.mjs), [test](../../test) |
| Folded node, app and scaffold | [kappa](../../kappa), [holo-search](../../holo-search), [kappa-distribution](../../kappa-distribution) |
| Separate workflow boundaries | [.github/workflows](../../.github/workflows) |

Follow the existing [verification map](../../VERIFICATION.md) and [repository governance](../../GOVERNANCE.md). Record exact-revision tests separately; this page does not change product gates.
