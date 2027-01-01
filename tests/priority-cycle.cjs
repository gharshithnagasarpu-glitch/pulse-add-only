const { JSDOM } = require("jsdom"),
  fs = require("fs"),
  vm = require("vm"),
  assert = require("node:assert/strict");
const autoSubmit = process.argv.includes("--submit");
const uncertain = process.argv.includes("--uncertain");
const saved = {},
  registered = [];
const list = ["AI5120", "AI6305", "AI6415"],
  cart = autoSubmit ? ["AI5120", "CS1111"] : ["AI5120"],
  clicks = [],
  tab = { id: 4, url: "https://pulse.iith.ac.in/academic-registration" };
let now = 100000,
  state,
  receive,
  reloads = 0,
  updated,
  next,
  timer,
  pass = 0;
const noop = () => {},
  event = { addListener: noop };
const chrome = {
  storage: {
    local: {
      set: async (o) => Object.assign(saved, o),
      remove: async (k) => delete saved[k],
      get: async () => ({
        ...saved,
        list,
        only: true,
        priorityModeSaved: true,
        seconds: 17,
      }),
    },
    session: {
      get: async () => ({ state: structuredClone(state) }),
      set: async (o) => (state = structuredClone(o.state)),
    },
  },
  runtime: {
    onMessage: { addListener: (f) => (receive = f) },
    onStartup: event,
    getURL: noop,
  },
  notifications: { onClicked: event, create: noop },
  alarms: { onAlarm: event, clear: noop, create: noop },
  action: { setBadgeText: noop, setBadgeBackgroundColor: noop },
  scripting: { executeScript: async () => [{ documentId: "doc" }] },
  tabs: {
    get: async () => tab,
    onUpdated: { addListener: (f) => (updated = f) },
    onRemoved: event,
    reload: async () => reloads++,
    sendMessage: async (id, m) => {
      next = m;
    },
  },
};
vm.runInNewContext(fs.readFileSync("worker.js", "utf8"), {
  chrome,
  console,
  crypto: require("crypto"),
  Date: { now: () => now },
  setTimeout: (fn, ms) => (timer = { fn, ms }),
  clearTimeout: () => (timer = null),
});
const send = (m, s = { tab }) => new Promise((r) => receive(m, s, r));
async function run() {
  const w = new JSDOM(
    `Course Registration January–June 2027 ADD Open
<button role="tab" aria-selected="true">Creative Arts</button><button>Submit registration</button>
${autoSubmit && !pass ? "<li>ID1054 Pending drop <button>Undo drop</button></li>" : ""}
${cart.map((c) => "<li>" + c + " Pending add <button>Remove</button></li>").join("")}
${list.map((c) => "<article>" + c + ' <button aria-label="Queue ' + c + ' under basket" ' + (pass === 1 || (pass === 0 && c === "AI6415") ? "disabled" : "") + ">Add</button></article>").join("")}`,
    { url: tab.url, runScripts: "outside-only" },
  ).window;
  Object.defineProperty(w.HTMLElement.prototype, "innerText", {
    get() {
      return [...this.childNodes]
        .map((x) => x.innerText ?? x.textContent)
        .join(" ");
    },
  });
  w.HTMLElement.prototype.getClientRects = () => [1];
  let handler, finish;
  const done = new Promise((r) => (finish = r));
  w.chrome = {
    runtime: {
      onMessage: { addListener: (f) => (handler = f) },
      sendMessage: async (m) => {
        const ok = await send(m);
        if (
          ["verified", "progress", "pause", "done", "end", "retry"].includes(
            m.type,
          )
        )
          finish();
        return ok;
      },
    },
  };
  w.document.addEventListener("click", (e) => {
    const c = e.target.getAttribute("aria-label")?.split(" ")[1];
    clicks.push(c || e.target.textContent);
    if (e.target.textContent === "Submit registration") {
      if (uncertain) {
        w.document.body.insertAdjacentHTML(
          "beforeend",
          '<div role="dialog">Review</div>',
        );
        return;
      }
      registered.push(...cart.splice(0));
      w.document.body.innerHTML =
        "January–June 2027 Registration submitted successfully " +
        registered
          .map((c) => "<article>" + c + " Registered</article>")
          .join("");
      return;
    }
    if (pass === 2)
      w.document.body.insertAdjacentHTML(
        "beforeend",
        '<div role="alert">Course full</div>',
      );
    else {
      cart.push(c);
      w.document.body.insertAdjacentHTML(
        "beforeend",
        "<li>" + c + " Pending add <button>Remove</button></li>",
      );
    }
  });
  w.eval(fs.readFileSync("scanner.js", "utf8"));
  handler(next, {}, () => {});
  const watchdog = setTimeout(() => {
    throw Error("Scan timed out");
  }, 5000);
  await done;
  clearTimeout(watchdog);
  w.close();
  console.log(pass, state.status, clicks);
}
(async () => {
  assert(
    await send(
      { cmd: "start", autoSubmit, live: true, tab: 4, list, only: true },
      {},
    ),
  );
  for (pass = 0; pass < 4; pass++) {
    await run();
    if (uncertain) {
      assert.equal(state.running, false);
      assert.ok(saved.unresolved.includes("ID1054"));
      assert.equal(clicks.filter((x) => x === "Submit registration").length, 1);
      assert.equal(
        await send(
          { cmd: "start", autoSubmit, live: true, tab: 4, list, only: true },
          {},
        ),
        false,
      );
      return;
    }
    if (pass === 3) break;
    assert.equal(state.phase, "waiting");
    assert.equal(timer.ms, 17000);
    assert.equal(state.pending, false);
    now += timer.ms;
    await timer.fn();
    assert.equal(reloads, pass + 1);
    await updated(4, { status: "complete" }, tab);
  }
  if (autoSubmit) {
    assert.deepEqual(clicks, [
      "AI6305",
      "Submit registration",
      "AI6415",
      "AI6415",
      "Submit registration",
    ]);
    assert.deepEqual(registered, ["AI5120", "CS1111", "AI6305", "AI6415"]);
    assert.equal(saved.unresolved, undefined);
    assert.match(state.status, /All priorities registered/);
  } else {
    assert.deepEqual(clicks, ["AI6305", "AI6415", "AI6415"]);
    assert.match(state.status, /All 3 priorities/);
  }
  assert.equal(state.running, false);
  assert.equal(timer, null);
})();
