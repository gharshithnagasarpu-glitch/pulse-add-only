# Pulse Add Only

Pulse Add Only is a Chrome extension for the **January–June 2027** registration window on [IITH Pulse](https://pulse.iith.ac.in/). It tries available courses in priority order under **Creative Arts** and checks whether each course appears in your cart.

**You control final submission.** The extension never submits the cart or removes a course.

## Install

1. Disable earlier Pulse automation extensions to avoid duplicate clicks.
2. Download [Pulse-Add-Only-1.7.0.zip](https://github.com/gharshithnagasarpu-glitch/pulse-add-only/releases/download/v1.7.0/Pulse-Add-Only-1.7.0.zip) and extract it.
3. Open `chrome://extensions` in Chrome and enable **Developer mode**.
4. Choose **Load unpacked** and select the extracted folder containing `manifest.json`.

## Preview and add courses

1. Sign in to Pulse and open the January–June 2027 registration page.
2. Select **Creative Arts** as the basket and **Regular** as the registration type.
3. Open the extension, enter course codes in priority order and save. Enable **Priorities only** to exclude courses outside your list.
4. Use **Preview** to check the matches without changing your cart.
5. Choose **Start Add only**. Keep the registration tab open. With a saved priority list, the extension refreshes at your chosen interval (24 seconds by default) and retries missing priorities in order. It skips courses visible in the cart. If you leave **Priorities only** unchecked, the first pass can also add LA1–5 and CA1–5 courses. Retries target only missing priorities. Without a list, the extension still makes one pass when matches appear.
6. Monitoring stops when every priority appears in the cart, the final window closes, or you press **Stop**. Check the activity log for progress. A pending drop, blocking dialog, sign-in problem or unexpected basket can pause monitoring. Review the cart before submitting manually.

Keep the cart visible so the extension can verify additions. A course you remove while monitoring may be added again. Stop monitoring before editing the cart.

## How v1.7.0 verifies additions

After each click, the extension watches for cart updates and messages for up to five seconds. A queued message lets it try the next course. At the end of the pass, queued courses share another 2.5 seconds for verification. Only a matching cart entry counts as confirmed.

Pulse can reject additions. The extension does not check timetable clashes or prerequisites. Resolve any blocking dialog manually and review the latest visible Pulse message if an addition remains unconfirmed.

## Test the refresh cycle locally

From the repository root, run `npm install --no-save --package-lock=false jsdom@31.3.0` and then `node tests/priority-cycle.cjs`. The test simulates Chrome and Pulse locally. It checks the refresh interval, unavailable and rejected courses, the exact sequence of Add clicks, and automatic stopping with a complete cart.
