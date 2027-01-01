const url = "https://pulse.iith.ac.in/academic-registration";
const db = chrome.storage.session;
const read = async () =>
  (await db.get("state")).state || { log: [], status: "Ready" };
const valid = (n) => Number.isInteger(n) && n >= 5 && n <= 3600;
const intervalMs = (s) => (valid(s.seconds) ? s.seconds : 24) * 1000;
let timer;
async function notify(id, title, message) {
  try {
    await chrome.notifications.create(id, {
      type: "basic",
      iconUrl: chrome.runtime.getURL("bell.png"),
      title,
      message,
      priority: 2,
      requireInteraction: true,
    });
    return true;
  } catch {
    return false;
  }
}
chrome.notifications.onClicked.addListener(async (id) => {
  if (!id.startsWith("pulse-")) return;
  const s = await read();
  const tab = await chrome.tabs.get(s.tab).catch(() => null);
  if (tab?.url?.startsWith("https://pulse.iith.ac.in/")) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  }
});
function schedule(s) {
  clearTimeout(timer);
  // A scheduled alarm covers longer waits when Chrome suspends the worker.
  if (s.due - Date.now() >= 30000) chrome.alarms.create("due", { when: s.due });
  else chrome.alarms.clear("due");
  timer = setTimeout(() => serial(checkDue), Math.max(0, s.due - Date.now()));
}
let queue = Promise.resolve();
function serial(fn) {
  const result = queue.then(fn);
  queue = result.catch(console.error);
  return result;
}
async function save(s, status) {
  s.status = status;
  s.log = [{ time: Date.now(), status }, ...s.log].slice(0, 80);
  await db.set({ state: s });
  await chrome.action.setBadgeText({
    text: s.running ? (s.live ? "LIVE" : "TEST") : s.issue ? "!" : "",
  });
  await chrome.action.setBadgeBackgroundColor({
    color: s.running ? "#00675e" : "#b34024",
  });
}
async function stop(s, why, issue = true) {
  clearTimeout(timer);
  s.running = false;
  s.issue = issue;
  await chrome.alarms.clear("watch");
  await chrome.alarms.clear("due");
  await save(s, why);
  if (issue)
    await notify("pulse-pause", "Pulse monitoring paused", why.slice(0, 160));
}
async function scan(s) {
  s.run = crypto.randomUUID();
  s.phase = "scanning";
  s.since = Date.now();
  await save(s, "Reading registration page");
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId: s.tab },
    files: ["scanner.js"],
  });
  if (!frame?.documentId) throw Error("No registration document");
  await chrome.tabs
    .sendMessage(
      s.tab,
      {
        run: s.run,
        live: s.live,
        list: s.list,
        only: s.only || !!s.retryPriorities,
        addOnly: true,
        autoSubmit: s.autoSubmit,
        confirmed: s.confirmed,
      },
      { documentId: frame.documentId },
    )
    .catch(() => {
      throw Error("Cannot start page check");
    });
}
// Only retry read-only work. Retire the scan token before scheduling a reload.
async function retry(s, reason, rateLimited = false) {
  if (
    s.pending ||
    s.submitting ||
    (await chrome.storage.local.get("unresolved")).unresolved
  )
    return stop(
      s,
      "Check pending changes and submissions before restarting. " + reason,
    );
  const tab = await chrome.tabs.get(s.tab).catch(() => null);
  if (
    !tab ||
    ![url, url + "/"].includes(tab.url) ||
    (tab.pendingUrl && ![url, url + "/"].includes(tab.pendingUrl))
  )
    return stop(s, "Registration tab changed. Check login and restart.");
  s.run = crypto.randomUUID();
  s.phase = "waiting";
  s.failures = (s.failures || 0) + 1;
  const delay = Math.max(intervalMs(s), rateLimited ? 60000 : 0);
  s.due = Date.now() + delay;
  await save(s, reason + " Refreshing in " + delay / 1000 + " seconds.");
  schedule(s);
  if (s.failures === 3)
    await notify(
      "pulse-retry",
      "Pulse • Retrying automatically",
      s.status.slice(0, 180),
    );
}
async function safe(s, fn) {
  try {
    return await fn();
  } catch (e) {
    await retry(
      s,
      "Page check failed. " + String(e?.message || e).slice(0, 100),
    );
  }
}
chrome.runtime.onMessage.addListener((m, sender, respond) => {
  serial(async () => {
    const s = await read();
    if (!sender.tab) {
      if (m.cmd === "priorities") {
        if (
          s.running ||
          !Array.isArray(m.list) ||
          typeof m.only !== "boolean" ||
          (m.only && !m.list.length) ||
          new Set(m.list).size !== m.list.length ||
          m.list.some(
            (c) =>
              typeof c !== "string" || !/^([A-Z]{2,5})\d{3,6}[A-Z]?$/.test(c),
          )
        )
          return false;
        await chrome.storage.local.set({
          list: m.list,
          only: m.only,
          priorityModeSaved: true,
        });
        return true;
      }
      if (m.cmd === "interval") {
        if (!valid(m.seconds)) return false;
        await chrome.storage.local.set({ seconds: m.seconds });
        if (s.running) {
          s.seconds = m.seconds;
          s.due = Date.now() + intervalMs(s);
          await db.set({ state: s });
          if (s.phase === "waiting") schedule(s);
        }
        return true;
      }
      if (m.cmd === "testAlert")
        return notify(
          "pulse-test",
          "Pulse test notification",
          "Opening alerts are enabled in Preview and Live.",
        );
      if (m.cmd === "reviewed" && !s.running) {
        await chrome.storage.local.remove("unresolved");
        return true;
      }
      if (m.cmd === "stop") {
        await stop(
          s,
          s.pending
            ? "Stopped. Verify the last cart or submission before restarting."
            : "Stopped by you",
          false,
        );
        return true;
      }
      if (m.cmd !== "start" || s.running) return false;
      if (m.live && (await chrome.storage.local.get("unresolved")).unresolved)
        return false;
      const t = await chrome.tabs.get(m.tab);
      if (t.url !== url && t.url !== url + "/") return false;
      const { seconds } = await chrome.storage.local.get("seconds");
      const {
        list = [],
        only: savedOnly = false,
        priorityModeSaved,
      } = await chrome.storage.local.get(["list", "only", "priorityModeSaved"]);
      const only = priorityModeSaved ? savedOnly : list.length > 0;
      if (only && !list.length) return false;
      if (
        m.live &&
        m.list &&
        (m.only !== only || JSON.stringify(list) !== JSON.stringify(m.list))
      )
        return false;
      const autoSubmit = m.live === true && m.autoSubmit === true;
      if (autoSubmit && (!list.length || !m.list)) return false;
      const next = {
        autoSubmit,
        list,
        only,
        confirmed: [],
        seconds: valid(seconds) ? seconds : 24,
        tab: t.id,
        run: crypto.randomUUID(),
        live: m.live === true,
        running: true,
        due: Date.now() + intervalMs({ seconds }),
        log: s.log,
      };
      await chrome.alarms.create("watch", { periodInMinutes: 1 });
      await safe(next, () => scan(next));
      return true;
    }
    if (
      !s.running ||
      s.tab !== sender.tab.id ||
      s.run !== m.run ||
      s.phase !== "scanning"
    )
      return false;
    if (m.type === "submit" && s.live && s.autoSubmit) {
      if (
        s.submitting ||
        !m.code?.adds?.length ||
        (await chrome.storage.local.get("unresolved")).unresolved
      )
        return false;
      s.submitting = m.code;
      s.pending = true;
      s.since = Date.now();
      await chrome.storage.local.set({ unresolved: m.text });
      await save(s, m.text);
      return true;
    }
    if (m.type === "verified" && s.submitting && s.autoSubmit) {
      if (JSON.stringify(s.submitting) !== JSON.stringify(m.code)) {
        await stop(s, "Batch mismatch. Check Pulse.");
        return false;
      }
      const { adds, drops } = s.submitting;
      s.confirmed = [...new Set([...s.confirmed, ...adds])].filter(
        (c) => !drops.includes(c),
      );
      s.pending = false;
      s.submitting = null;
      await chrome.storage.local.remove("unresolved");
      const missing = s.list.filter((c) => !s.confirmed.includes(c));
      if (!missing.length) {
        await stop(
          s,
          "All priorities registered. Pulse confirmed the batch.",
          false,
        );
        return true;
      }
      m = {
        ...m,
        type: "progress",
        text: "Batch confirmed. Rechecking " + missing.join(", "),
      };
    }
    if (m.type === "retry") {
      await retry(s, m.text, m.code === "rate");
      return false;
    }
    if (m.type === "window") {
      if (m.text === "closed") {
        s.open = false;
        s.matches = false;
        await db.set({ state: s });
        return true;
      }
      if (m.text !== "open" || s.open) return true;
      s.open = await notify(
        "pulse-open",
        "IITH Pulse • Add is open",
        "Jan–Jun 2027. Dates vary by segment. Check available courses now.",
      );
      await save(
        s,
        s.open
          ? "Add open • Alert sent to Chrome"
          : "Add open • Check Chrome notification permissions",
      );
      return true;
    }
    if (m.type === "matches") {
      if (!m.text) {
        s.matches = false;
        await db.set({ state: s });
        return true;
      }
      if (!s.matches) {
        s.matches = await notify(
          "pulse-matches",
          "Pulse • Matching courses detected",
          "Visible matches include " +
            m.text.slice(0, 100) +
            ". Check registration now.",
        );
        await save(s, "Add buttons detected • " + m.text.slice(0, 150));
      }
      return true;
    }
    if (m.type === "result" && s.live) {
      s.since = Date.now();
      await save(s, m.text);
      return true;
    }
    if (m.type === "pause" || m.type === "end") {
      await stop(s, m.text, m.type === "pause");
      return true;
    }
    // A finished pass is safe to refresh. An interrupted click still pauses.
    if (m.type === "progress" && s.live && s.list.length) {
      s.pending = false;
      s.retryPriorities = true;
      s.failures = 0;
      s.phase = "waiting";
      s.due = Date.now() + intervalMs(s);
      await save(s, m.text + " in " + intervalMs(s) / 1000 + " seconds.");
      schedule(s);
      return true;
    }
    if (m.type === "done" && s.pending) {
      await stop(s, "Unverified change. Check the cart before restarting.");
      return false;
    }
    if (m.type === "done") {
      if (s.live && s.list.length) s.due = Date.now() + intervalMs(s);
      s.failures = 0;
      s.pending = false;
      s.phase = "waiting";
      await save(s, m.text);
      schedule(s);
      return true;
    }
    if (m.type === "action" && s.live) {
      s.since = Date.now();
      s.pending = true;
      await save(s, m.text);
      return true;
    }
    return m.type === "active";
  }).then(respond, () => respond(false));
  return true;
});
// The alarm is a recovery check in case Chrome suspended the worker.
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "watch" || a.name === "due") return serial(checkDue);
});
async function checkDue() {
  const s = await read();
  if (!s.running) return;
  await safe(s, async () => {
    const t = await chrome.tabs.get(s.tab);
    if (
      ![url, url + "/"].includes(t.url) ||
      (t.pendingUrl && ![url, url + "/"].includes(t.pendingUrl))
    )
      return stop(s, "Registration tab changed. Sign in and restart.");
    if (s.phase !== "waiting") {
      if (Date.now() - s.since > 110000) await retry(s, "Pulse timed out.");
      return;
    }
    if (Date.now() < s.due) return schedule(s);
    if ((t.status === "loading" || t.pendingUrl) && !s.failures) {
      s.loadingSince ??= Date.now();
      if (Date.now() - s.loadingSince >= 110000)
        return retry(s, "Page load stalled.");
      s.due = Date.now() + intervalMs(s);
      await save(s, "Page loading. Skipping this refresh.");
      return schedule(s);
    }
    delete s.loadingSince;
    s.phase = "loading";
    s.since = Date.now();
    s.due = s.since + intervalMs(s);
    await save(s, "Refreshing Pulse");
    await chrome.tabs.reload(s.tab);
  });
}
chrome.tabs.onUpdated.addListener((id, change, t) => {
  if (!change.url && change.status !== "complete") return;
  return serial(async () => {
    const s = await read();
    if (!s.running || id !== s.tab) return;
    if (![url, url + "/"].includes(t.url))
      return stop(s, "Left registration page. Check sign-in and submissions.");
    if (change.status === "complete" && s.phase === "scanning" && s.pending)
      return stop(
        s,
        "Page reloaded during an action. Check cart and submissions.",
      );
    if (
      change.status === "complete" &&
      (s.phase === "loading" || s.phase === "scanning")
    )
      await safe(s, () => scan(s));
  });
});
chrome.tabs.onRemoved.addListener((id) =>
  serial(async () => {
    const s = await read();
    if (s.running && s.tab === id) await stop(s, "Registration tab closed.");
  }),
);
chrome.runtime.onStartup.addListener(async () => {
  if (!(await read()).running) {
    await chrome.alarms.clear("watch");
    await chrome.alarms.clear("due");
    await chrome.action.setBadgeText({ text: "" });
  }
});
