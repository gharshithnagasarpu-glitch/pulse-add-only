# Pulse Add Only

Pulse Add Only is a Chrome extension for the **January–June 2027** registration window on [IITH Pulse](https://pulse.iith.ac.in/). It tries available courses in priority order under **Creative Arts** and checks whether each course appears in your cart.

**You control final submission.** The extension never submits the cart or removes a course.

## Install

1. Disable earlier Pulse automation extensions to avoid duplicate clicks.
2. Download [Pulse-Add-Only-1.6.2.zip](https://github.com/gharshithnagasarpu-glitch/pulse-add-only/releases/download/v1.6.2/Pulse-Add-Only-1.6.2.zip) and extract it.
3. Open `chrome://extensions` in Chrome and enable **Developer mode**.
4. Choose **Load unpacked** and select the extracted folder containing `manifest.json`.

## Preview and add courses

1. Sign in to Pulse and open the January–June 2027 registration page.
2. Select **Creative Arts** as the basket and **Regular** as the registration type.
3. Open the extension, enter course codes in priority order and save. Enable **Priorities only** to exclude courses outside your list.
4. Use **Preview** to check the matches without changing your cart.
5. Choose **Start Add only**. Keep the registration tab open. Once matching Add buttons appear, the extension makes one pass and skips courses already pending.
6. Review the cart in Pulse before submitting manually. Check for delayed additions before retrying.

## How v1.6.2 verifies additions

After each click, the extension watches for cart updates and messages for up to five seconds. A queued message lets it try the next course. At the end of the pass, queued courses share another 2.5 seconds for verification. Only a matching cart entry counts as confirmed.

Pulse can reject additions. The extension does not check timetable clashes or prerequisites. Resolve any blocking dialog manually and review the latest visible Pulse message if an addition remains unconfirmed.
