# Pulse Course Watch

Chrome extension for the January–June 2027 registration window on [IITH Pulse](https://pulse.iith.ac.in/). It checks the Creative Arts basket for priority courses and retries missing codes at your chosen interval.

**Version 2.0 adds optional automatic submission.** The repository retains its original name. Auto-submit applies to the whole Pulse cart, including manually added courses and pending drops. A queued drop can remove a course you are currently taking.

## Install or upgrade

1. Stop earlier Pulse monitors and disable any duplicate extensions.
2. Download [Pulse-Course-Watch-2.0.0.zip](https://github.com/gharshithnagasarpu-glitch/pulse-add-only/releases/download/v2.0.0/Pulse-Course-Watch-2.0.0.zip) and extract it.
3. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`. If replacing an existing unpacked installation in its original folder, click **Reload**.
4. Check your saved priorities and refresh interval. A new installation may have separate settings.

## Start a run

1. Sign in and open the January–June 2027 registration page. Select **Creative Arts** and **Regular**. Keep that tab open and the cart visible.
2. Enter one course code per line, highest priority first. Check **Priorities only** to prevent fallback additions. Otherwise the first pass can also add LA1–5 and CA1–5 courses. This setting never limits what Pulse submits.
3. Save your list. Choose a refresh interval from 5 to 3600 seconds (default 24). Use **Preview** to inspect matches without clicking Add or Submit. Stop Preview before starting a live run.
4. Review all pending changes. Use automation only if permitted by IITH. Choose a mode and acknowledge the displayed scope.

| Mode | Behavior |
| --- | --- |
| Start Add only | Adds courses and retries missing priorities until they appear in the cart. Leaves submission to you. |
| Auto-submit each batch → Start and submit | Requires a priority list. Attempts available courses in order, then clicks Submit registration once for the entire batch. Includes existing additions and drops, even outside the list. Retries missing priorities after confirmation. |

Auto-submit starts unchecked. A cart containing only drops waits for an addition while priorities remain. A manual addition can trigger submission even when no new priority is available. Avoid changing the cart from another tab or device during a run.

## Verification and recovery

The extension watches visible Pulse controls. It skips Sanskrit and leaves eligibility, capacity and clash decisions to Pulse. A queued message alone does not confirm an addition. Chrome can delay refresh timers.

Before submitting, the extension rechecks the basket, term, recognized cart entries and Submit control. It looks for a new success message, a cleared cart and registered course rows. Monitoring ends when all priorities are confirmed, the final window closes or you press **Stop**. Stop cannot cancel a request already sent.

If a submission is uncertain, the extension blocks another live run. Check the Pulse submissions page, registered courses and pending changes before choosing **I checked the outcome and cart**. A dialog, navigation or receipt without course details may require manual review. Verify drops separately in Pulse.

## Local tests

With Node.js and npm, run these commands from the repository root. Tests use simulated Chrome APIs and Pulse pages.

```sh
npm install --no-save --package-lock=false jsdom@31.3.0
node tests/priority-cycle.cjs
node tests/priority-cycle.cjs --submit
node tests/priority-cycle.cjs --submit --uncertain
```
