# Demo corpses

Three tiny dead projects used by the `/summon` quick picks and the demo walkthrough (Requirement 11.4). Each lives in its own folder with a `corpse.json` (`name`, `description`, `legacy_type`). The code is pure (no network, no filesystem side effects at import), so the sandbox harness can call the units directly.

Traps are deliberate legacy behaviors. A faithful port that silently "fixes" them fails differential testing, and the shrunk counterexample shows it.

## text-utility (`python2`)

File: `text-utility/textutil.py`

| Unit | Trap | Expected counterexample |
|---|---|---|
| `textutil:average_word_length` | Integer division (`7 / 2 == 3`). | `args: ["abc defg"]` -> legacy `3`, naive Py3 `3.5` |
| `textutil:shout` | `unicode()` builtin removed in Py3. | any text -> legacy upper-cased text, naive Py3 `NameError` |
| `textutil:is_text` | `basestring` removed in Py3. | `args: ["a"]` -> legacy `true`, naive Py3 `NameError` |
| `textutil:word_counts` | `dict.has_key` removed in Py3. | `args: ["a a"]` -> legacy `{"a": 2}`, naive Py3 `AttributeError` |

## number-formatter (`python2`)

File: `number-formatter/formatter.py`

| Unit | Trap | Expected counterexample |
|---|---|---|
| `formatter:round_half_up` | Py2 rounds halves away from zero; Py3 rounds half to even. | `args: [2.5]` -> legacy `3.0`, naive Py3 `2` (also `0.5`, `-0.5`) |
| `formatter:percent` | Integer division. | `args: [1, 3]` -> legacy `33`, naive Py3 `33.33...` |
| `formatter:format_duration`, `ordinal`, `days_in_month` | None (control units that should match; `%d` truncates in both versions). | none expected |

## jquery-cart (`jquery`)

Files: `jquery-cart/cart.js`, `jquery-cart/index.html`. Loaded with the harness `--legacy` mode (classic script). The jQuery wiring (`$(document).ready`, `.live`, `.bind`, `$.ajax` callbacks) is guarded so the file loads without jQuery.

| Unit | Trap | Expected counterexample |
|---|---|---|
| `cart.js:money` | `toFixed` rounds the binary value. | `args: [1.005]` -> legacy `"1.00"`, a "correct" half-up port gives `"1.01"` |
| `cart.js:parseQty` | `parseInt` truncates and ignores trailing text. | `args: ["3.9"]` -> `3`, `args: ["2abc"]` -> `2` |
| `cart.js:cartTotal` | Float accumulation and `toFixed` rounding. | `args: [[1.005], ["1"], 0]` -> legacy `"1.00"`, decimal arithmetic gives `"1.01"`; `args: [[1], ["3.9"], 0]` -> `"3.00"` |
| `cart.js:applyDiscount` | Same `toFixed` rounding after a percentage. | `args: [2.675, 0]` -> legacy `"2.67"` |
