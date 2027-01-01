const $ = (id) => document.getElementById(id);
let running = false,
  unresolved = false;
$("testAlert").onclick = async () => {
  const ok = await chrome.runtime.sendMessage({ cmd: "testAlert" });
  $("alertStatus").textContent = ok ? "Sent to Chrome" : "Alerts unavailable";
};
$("reviewed").onclick = async () => {
  await chrome.runtime.sendMessage({ cmd: "reviewed" });
  await render();
};
let dirty = false,
  ready = false;
function parse() {
  const list = $("codes")
    .value.split(/[\n,;]+/)
    .map((t) =>
      t
        .trim()
        .replace(/^\d+[.)]\s*/, "")
        .replace(/^([A-Z]{2,5})[ -]+/i, "$1")
        .toUpperCase(),
    )
    .filter(Boolean);
  const only = $("only").checked;
  const bad = list.find((c) => !/^([A-Z]{2,5})\d{3,6}[A-Z]?$/.test(c));
  const error = bad
    ? "Check code " + bad
    : new Set(list).size !== list.length
      ? "Remove duplicate codes."
      : only && !list.length
        ? "Add at least one course."
        : "";
  $("rank").textContent = list.length
    ? list.map((c, i) => i + 1 + ". " + c).join("  →  ")
    : "Default order • LA1–5 then CA1–5";
  const autoSubmit = $("autoSubmit").checked;
  $("live").textContent = autoSubmit ? "Start and submit" : "Start Add only";
  $("cartLabel").textContent = autoSubmit
    ? "I authorize all cart additions and drops on each batch."
    : only
      ? "Add only my priorities. No submission."
      : "Include LA1–5 then CA1–5 on the first pass. No submission.";
  return { list, only, error, autoSubmit };
}
function draft() {
  dirty = true;
  $("agree").checked = false;
  $("feedback").textContent = parse().error || "Save changes before starting.";
  update();
}
$("codes").oninput = draft;
$("only").onchange = draft;
$("savePrefs").onclick = async () => {
  const { list, only, error } = parse();
  if (error) {
    $("feedback").textContent = error;
    return;
  }
  if (!(await chrome.runtime.sendMessage({ cmd: "priorities", list, only }))) {
    $("feedback").textContent = "Stop monitoring and try again.";
    return;
  }
  displayPrefs(list, only);
  $("feedback").textContent = "Saved on this device.";
};
function displayPrefs(list, only) {
  $("codes").value = list.join("\n");
  $("only").checked = only;
  $("priorityTitle").textContent =
    "Course priorities · " + list.length + (only ? " · Only" : "");
  dirty = !!parse().error;
  ready = true;
  update();
}
chrome.storage.local
  .get(["list", "only", "priorityModeSaved"])
  .then((p) =>
    displayPrefs(
      p.list || [],
      p.priorityModeSaved ? !!p.only : !!p.list?.length,
    ),
  );
function update() {
  $("autoSubmit").disabled = running || !ready;
  $("prefs").disabled = running || !ready;
  if (running)
    $("feedback").textContent = "Stop monitoring to edit priorities.";
  else if ($("feedback").textContent === "Stop monitoring to edit priorities.")
    $("feedback").textContent = "";

  $("live").disabled =
    !ready ||
    dirty ||
    running ||
    unresolved ||
    ($("autoSubmit").checked && !$("codes").value.trim()) ||
    !$("agree").checked;
  $("preview").disabled = $("agree").disabled = running || dirty || !ready;
  $("stop").disabled = !running;
}
async function render() {
  const { state: s } = await chrome.storage.session.get("state");
  const wasRunning = running;
  running = !!s?.running;
  if (running || wasRunning) {
    $("autoSubmit").checked = running && !!s.autoSubmit;
    parse();
  }
  const data = await chrome.storage.local.get("unresolved");
  unresolved = !!data.unresolved;
  $("review").hidden = !unresolved || running;
  $("attempt").textContent = unresolved
    ? "Verify this attempt before another live run. " + data.unresolved
    : "";
  $("mode").textContent = running
    ? s.live
      ? s.autoSubmit
        ? "Auto-submit"
        : s.only
          ? "Auto • priorities"
          : "Live"
      : "Preview"
    : s?.issue
      ? "Paused"
      : "Idle";
  $("status").textContent =
    s?.status || "Open this extension from your signed-in registration page.";
  $("log").replaceChildren(
    ...(s?.log || []).map((e) => {
      const li = document.createElement("li"),
        tm = document.createElement("time");
      tm.textContent = new Date(e.time).toLocaleTimeString();
      li.append(tm, e.status);
      return li;
    }),
  );
  update();
}
$("autoSubmit").onchange = () => {
  $("agree").checked = false;
  parse();
  update();
};
$("agree").onchange = update;
for (const id of ["preview", "live", "stop"])
  $(id).onclick = async () => {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    const ok = await chrome.runtime.sendMessage({
      cmd: id === "stop" ? "stop" : "start",
      tab: tab.id,
      live: id === "live",
      ...(id === "live" ? parse() : {}),
    });
    $("agree").checked = false;
    await render();
    if (!ok)
      $("status").textContent =
        "Open the Pulse registration page in the active tab first.";
  };
function showInterval(seconds) {
  const value =
    Number.isInteger(seconds) && seconds >= 5 && seconds <= 3600 ? seconds : 24;
  $("current").textContent = value;
  $("seconds").value = value;
}
chrome.storage.local
  .get("seconds")
  .then(({ seconds }) => showInterval(seconds));
$("seconds").oninput = () => {
  $("hint").textContent = "Choose Apply to save this interval.";
};
$("interval").onsubmit = async (event) => {
  event.preventDefault();
  const seconds = $("seconds").valueAsNumber;
  $("apply").disabled = true;
  try {
    const ok = await chrome.runtime.sendMessage({ cmd: "interval", seconds });
    if (!ok) throw Error();
    showInterval(seconds);
    $("hint").textContent = "Saved · Every " + seconds + " seconds";
  } catch {
    $("hint").textContent =
      "Could not save. Enter 5–3600 whole seconds and retry.";
  } finally {
    $("apply").disabled = false;
  }
};
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.seconds)
    showInterval(changes.seconds.newValue);
  if (area === "session" || changes.unresolved) render();
});
render();
