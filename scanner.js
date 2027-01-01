(() => {
  // Only visible controls in the signed-in registration page are used.
  if (globalThis.pulseListener)
    chrome.runtime.onMessage.removeListener(globalThis.pulseListener);
  const clean = (s) =>
    String(s || "")
      .replace(/\s+/g, " ")
      .trim();
  // Reuse DOM reads within a synchronous pass only. Never carry a snapshot across awaits.
  let frame;
  function snapshot() {
    if (!frame) {
      frame = { texts: new WeakMap(), queries: new WeakMap() };
      queueMicrotask(() => {
        frame = null;
      });
    }
    return frame;
  }
  function txt(e) {
    if (!e) return "";
    const cache = snapshot().texts;
    if (!cache.has(e)) cache.set(e, clean(e.innerText ?? e.textContent));
    return cache.get(e);
  }
  const visible = (e) =>
    e.getClientRects().length > 0 &&
    !e.closest("[hidden],[aria-hidden=true],[inert]") &&
    getComputedStyle(e).visibility !== "hidden";
  function all(q, root = document) {
    const queries = snapshot().queries;
    if (!queries.has(root)) queries.set(root, new Map());
    const map = queries.get(root);
    if (!map.has(q)) map.set(q, [...root.querySelectorAll(q)].filter(visible));
    return map.get(q);
  }
  const enabled = (e) =>
    !e.matches(":disabled,[aria-disabled=true],[data-disabled]");
  const controls = (re, root) =>
    all("button,[role=button]", root).filter(
      (e) => re.test(txt(e) || e.getAttribute("aria-label")) && enabled(e),
    );
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const body = () => txt(document.body);
  const limited = () =>
    /too many requests|rate limit(?:ed| exceeded)|(?:error|http|status)\s*429\b/i.test(
      body(),
    );
  const outage = () =>
    limited() ||
    /\b(?:500 internal server error|502 bad gateway|503 service unavailable|504 gateway timeout|internal server error|bad gateway|gateway timeout|request timed out|connection (?:lost|refused|reset)|something went wrong|unexpected error|server error|error loading|network request failed|load failed|could not load|unable to (?:load|fetch)|this site can.t be reached|no internet)\b|(?:error|http|status)\s*5\d\d\b|403.{0,6}forbidden|IITH VPN or campus network|temporarily unavailable|short maintenance update|briefly offline|service unreachable|failed to (load|fetch)|service unavailable|network error|try again later/i.test(
      body(),
    );
  const loading = () =>
    /checking session|loading (?:your |available |offered )?(semester|registrations|courses|baskets|offerings)|please wait/i.test(
      body(),
    ) || all("[aria-busy=true]").length;
  const term = /\bjan(?:uary)?\s*[-–—/]\s*jun(?:e)?\s+2027\b/i;
  const codeRE = /\b([A-Z]{2,5})\s*[- ]?(\d{3,6}[A-Z]?)\b/gi;
  const codes = (s) =>
    [...s.matchAll(codeRE)]
      .filter(
        (m) =>
          !/\s/.test(m[0]) ||
          !/^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|year|slot|term|seats?|total|room|limit|batch|of|left|from|code|in|max|cap|class)$/i.test(
            m[1],
          ),
      )
      .map((m) => (m[1] + m[2]).toUpperCase());
  const sanskrit = /sansk[rṛ]it|samskrit|sa[mṃ]sk[rṛ](?:i)?t|संस्कृत/i;
  const addButtons = (root = document) =>
    all("button,[role=button]", root).filter((e) => /^add$/i.test(txt(e)));
  function correctTerm() {
    const selectors = all("select,[role=combobox],button")
      .map((e) => (e.selectedOptions ? txt(e.selectedOptions[0]) : txt(e)))
      .filter(
        (t) => /^(?:semester[: ]*)?(jan|jul|aug)/i.test(t) && /\d{4}/.test(t),
      );
    if (selectors.length) return selectors.every((t) => term.test(t));
    const text = body();
    return (
      term.test(text) &&
      !/\b(?:jul\w*|aug\w*|jan\w*)\s*[-–—/]\s*(?:dec\w*|jun\w*)\s+\d{4}/i.test(
        text.replace(new RegExp(term.source, "ig"), ""),
      )
    );
  }
  function gate(priorityRun) {
    if (
      !/^\/academic-registration\/?$/.test(location.pathname) ||
      location.origin !== "https://pulse.iith.ac.in"
    )
      return "pause|Registration tab changed.";
    if (
      /session (?:has )?expired|sign in to continue|log in to continue|enter (?:your )?otp/i.test(
        body(),
      )
    )
      return "pause|Sign in to Pulse and restart.";
    if (
      !priorityRun &&
      (outage() || loading()) &&
      (controls(/^submit(?: registration)?(?:\s*\(\d+\))?$/i).length ||
        /\bpending (?:add|drop)\b/i.test(body()) ||
        controls(/^(?:undo|remove|cancel add)\b/i).length)
    )
      return "pause|Page error with pending changes. Check the cart.";
    if (!body()) return "retry|Pulse page empty.";
    if (limited()) return "retry|Pulse rate limit.|rate";
    if (outage()) return "retry|Academics unreachable.";
    if (loading()) return "retry|Still loading.";
    if (!/course registration/i.test(body()))
      return "pause|Check login and registration page.";
    if (!correctTerm())
      return "done|Waiting for a confirmed Jan–Jun 2027 semester.";
    if (
      /all add windows (?:have )?(?:ended|closed)|registration period (?:has )?ended|last add date (?:has )?passed for all segments/i.test(
        body(),
      )
    )
      return "end|Final Add window closed.";
    if (
      /registration closed|add (?:window )?(?:is )?closed|no open registration/i.test(
        body(),
      )
    )
      return "done|Add closed. Waiting for an opening.";
    if (
      !/\badd(?: window| period)?(?: is|:)? (?:now )?open\b|\bregistration (?:is )?open\b/i.test(
        body(),
      )
    )
      return "done|Waiting for an explicit open registration status.";
    if (all("[role=dialog],dialog[open],[role=alertdialog]").length)
      return "pause|Review the open dialog in Pulse.";
    return "";
  }
  function rowFor(node) {
    for (
      let e = node.parentElement;
      e && e !== document.body;
      e = e.parentElement
    ) {
      const t = txt(e);
      if (t.length > 1200) break;
      const found = [...new Set(codes(t))];
      if (found.length === 1 && addButtons(e).length <= 1) return e;
    }
  }
  function rows() {
    return (snapshot().rows ??= readRows());
  }
  function readRows() {
    const set = new Set(
      all("tr,[role=row],article,li,[data-course-code],.course-card"),
    );
    for (const b of [
      ...addButtons(),
      ...all("button,[role=button]").filter((b) =>
        /^(?:remove|drop|undo|cancel add|undo add|undo drop)(?:\s+[a-z]{2,5}\d{3,6})?$/i.test(
          txt(b) || b.getAttribute("aria-label"),
        ),
      ),
    ]) {
      if (set.has(b.parentElement)) continue;
      const r = rowFor(b);
      if (r) set.add(r);
    }
    return [...set]
      .map((e) => {
        const t = txt(e),
          cs = [...new Set(codes(t))],
          adds = addButtons(e);
        return {
          e,
          t,
          code:
            cs.length === 1
              ? cs[0]
              : adds.length === 1
                ? clean(e.getAttribute("data-course-code") || t)
                    .match(/^([a-z]{2,5}\d{3,6}[a-z]?)\b/i)?.[1]
                    .toUpperCase()
                : null,
          button: adds.length === 1 ? adds.find(enabled) : null,
        };
      })
      .filter((r) => r.code);
  }
  const nameOK = (t) => /^creative arts(?:\s*\(\d+\)|\s+\d+)?$/i.test(clean(t));
  const basketControls = () => [
    ...all("button,[role=tab],[role=radio],label,[role=button]").filter(
      (e) =>
        nameOK(txt(e) || e.getAttribute("aria-label")) &&
        enabled(e) &&
        !e.closest("tr,article,[role=row]"),
    ),
    ...all("select").filter(
      (e) =>
        enabled(e) && [...e.options].some((o) => nameOK(txt(o)) && !o.disabled),
    ),
  ];
  const checked = (e) =>
    e.matches(
      "[aria-selected=true],[aria-pressed=true],[aria-checked=true],[data-state=active],[data-state=checked],[aria-current=true]",
    ) ||
    e.control?.checked ||
    e.querySelector("input:checked") ||
    (e.selectedOptions && nameOK(txt(e.selectedOptions[0])));
  const rightBasket = () => {
    const bs = basketControls();
    return (
      bs.length === 1 &&
      checked(bs[0]) &&
      regular() &&
      !all(
        "[role=tab][aria-selected=true],[role=radio][aria-checked=true]",
      ).some((e) => /backlog|audit/i.test(txt(e)))
    );
  };
  const regular = () =>
    !all("select,[role=combobox]").some((e) =>
      /^(backlog|audit)$/i.test(
        e.selectedOptions ? txt(e.selectedOptions[0]) : txt(e),
      ),
    );
  const modal = "dialog[open],[role=alertdialog],[role=dialog]";
  const notices =
    modal +
    ",[role=alert],[role=status],[aria-live],.toast,.snackbar,[data-sonner-toast],[class*=Toast],[class*=Snackbar]";
  const overlays = notices.replace(",[aria-live]", "");
  function messages() {
    return new Map(
      all(notices)
        .map((e) => [e, txt(e).slice(0, 240)])
        .filter(([, t]) => t),
    );
  }
  // Cart rows can contain adjacent inline elements with no separating spaces.
  function cartCodes() {
    const cache = snapshot();
    if (cache.cart) return cache.cart;
    const found = new Set();
    for (const row of document.querySelectorAll(
      "li,[role=listitem],tr,[role=row],[data-cart-item],.cart-item",
    )) {
      if (
        !/pending|queued|in cart|remove|undo add|cancel add/i.test(
          row.textContent,
        ) ||
        !visible(row) ||
        row.closest(overlays)
      )
        continue;
      const parts = [];
      function collect(node) {
        if (node.nodeType === 3) parts.push(node.nodeValue);
        else if (node === row || visible(node))
          for (const child of node.childNodes)
            if (child.nodeType === 1 || child.nodeType === 3) collect(child);
      }
      collect(row);
      const t = clean(parts.join(" "));
      if (
        !/\b(pending add|add queued|add pending|in cart|remove|undo add|cancel add)\b/i.test(
          t,
        ) ||
        /pending drop|will drop|undo drop/i.test(t) ||
        addButtons(row).length
      )
        continue;
      const cs = [...new Set(codes(t))];
      if (cs.length === 1) found.add(cs[0]);
    }
    return (cache.cart = found);
  }
  const inCart = (code) => cartCodes().has(code);
  function button(code) {
    // Pulse labels its Add controls with the exact course code. Prefer that
    // identity over scanning text from hundreds of unrelated offering cards.
    if (/^[A-Z]{2,5}\d{3,6}[A-Z]?$/.test(code)) {
      const targets = document.querySelectorAll(
        'button[aria-label^="Queue ' + code + ' " i]',
      );
      if (targets.length) {
        for (const target of targets) {
          const card = target.closest(
            "article,tr,[role=row],.course-card,[data-course-code]",
          );
          if (
            !card ||
            !visible(target) ||
            !enabled(target) ||
            !/^add$/i.test(txt(target)) ||
            target.closest(overlays + ",a[href]") ||
            (target.form && target.type !== "button") ||
            sanskrit.test(txt(card)) ||
            codes(txt(card))[0] !== code
          )
            continue;
          return target;
        }
        return null;
      }
    }
    return rows().find(
      (r) =>
        r.code === code &&
        r.button &&
        !sanskrit.test(r.t) &&
        !r.button.closest(overlays + ",a[href]") &&
        !(r.button.form && r.button.type !== "button"),
    )?.button;
  }
  function ready() {
    return (
      location.origin === "https://pulse.iith.ac.in" &&
      /^\/academic-registration\/?$/.test(location.pathname) &&
      correctTerm() &&
      rightBasket() &&
      !all(modal).length
    );
  }
  // Wake on DOM updates instead of polling the entire catalog on a timer.
  function watch(read, limit, trigger) {
    return new Promise((resolve, reject) => {
      let timer;
      const observer = new MutationObserver(check);
      function finish(value, error) {
        observer.disconnect();
        clearTimeout(timer);
        if (error) reject(error);
        else resolve(value);
      }
      function check() {
        frame = null;
        try {
          const result = read();
          if (result) finish(result);
        } catch (e) {
          finish(null, e);
        }
      }
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: [
          "hidden",
          "aria-hidden",
          "disabled",
          "aria-disabled",
          "class",
        ],
      });
      timer = setTimeout(() => {
        check();
        finish(null);
      }, limit);
      try {
        trigger?.();
        check();
      } catch (e) {
        finish(null, e);
      }
    });
  }
  async function attempt(code, b) {
    const previous = messages();
    let notice = "";
    const result = await watch(
      () => {
        if (inCart(code)) return "cart";
        for (const [e, t] of messages()) {
          if (
            previous.get(e) === t ||
            !t ||
            /^(loading|please wait|adding|processing)\b/i.test(t)
          )
            continue;
          const ids = codes(t);
          if (
            ids.length &&
            !ids.includes(code) &&
            /queued|submit to register/i.test(t)
          )
            continue;
          notice = t;
          if (
            /\bqueued\s+/i.test(t) &&
            ids.length === 1 &&
            ids[0] === code &&
            !/not queued|failed|unable/i.test(t)
          )
            return "queued";
          if (
            e.matches(
              modal +
                ",[role=alert],.toast,.snackbar,[data-sonner-toast],[class*=Toast],[class*=Snackbar]",
            ) ||
            /\b(clashes|prerequisites|failed|cannot|error|full|closed|denied|unavailable)\b/i.test(
              t,
            )
          )
            return "message";
        }
      },
      5000,
      () => b.click(),
    );
    if (result === "cart") return "In cart";
    if (result === "queued") return "Queued by Pulse • Checking cart";
    return "Cart unconfirmed • " + (notice || "No pop-up seen");
  }
  function registrationButton() {
    const buttons = controls(/^submit registration(?:\s*\(\d+\))?$/i);
    for (const b of controls(/^submit(?:\s*\(\d+\))?$/i)) {
      for (
        let e = b.parentElement;
        e && e !== document.body;
        e = e.parentElement
      ) {
        if (txt(e).length > 600) break;
        if (
          all("h2,h3,[role=heading]", e).some((h) =>
            /^submit registration$/i.test(txt(h)),
          ) &&
          /pending until you submit|this step is mandatory|pending changes? will not count until you submit/i.test(
            txt(e),
          )
        ) {
          buttons.push(b);
          break;
        }
      }
    }
    if (buttons.length !== 1 || buttons[0].closest(overlays + ",a[href]"))
      return null;
    return buttons[0];
  }
  const dropPattern =
    /\b(?:pending drop|drop pending|drop queued|will drop|undo drop)\b/i;
  function dropCodes() {
    return [
      ...new Set(
        rows()
          .filter((r) => !r.e.closest(overlays) && dropPattern.test(r.t))
          .map((r) => r.code),
      ),
    ].sort();
  }
  function registeredCodes() {
    return (snapshot().registered ??= new Set(
      rows()
        .filter(
          (r) =>
            !r.e.closest(overlays) &&
            !addButtons(r.e).length &&
            /\b(registered|enrolled)\b/i.test(r.t) &&
            !/\b(not|pending|queued|failed|rejected|cancelled|dropped|waitlisted|unregistered)\b/i.test(
              r.t,
            ),
        )
        .map((r) => r.code),
    ));
  }
  function submitPlan() {
    if (!ready() || gate(true)) return null;
    const adds = [...cartCodes()].sort(),
      drops = dropCodes(),
      b = registrationButton();
    if (!b || !adds.length || (dropPattern.test(body()) && !drops.length))
      return null;
    const count = (txt(b) || b.getAttribute("aria-label") || "").match(
      /\((\d+)\)$/,
    );
    if (count && Number(count[1]) !== adds.length + drops.length) return null;
    return { b, adds, drops };
  }
  async function submitBatch(send) {
    const pause = (text) => send("pause", text);
    const success =
      /\b(?:registration (?:submitted|successful)|successfully submitted|submission (?:successful|received))\b/i;
    const plan = await watch(submitPlan, 3000);
    if (!plan || success.test(body()))
      return pause(
        "Check the cart and Submit registration control before restarting.",
      );
    const { b, adds, drops } = plan;
    const summary =
      "Submit entire cart • Add " +
      adds.join(", ") +
      (drops.length ? " • Drop " + drops.join(", ") : "");
    if (!(await send("submit", summary, { adds, drops }))) return;
    const check = submitPlan();
    if (
      check?.b !== b ||
      JSON.stringify([adds, drops]) !==
        JSON.stringify([check.adds, check.drops]) ||
      success.test(body())
    )
      return pause(
        "Cart or registration control changed. Check Pulse before restarting.",
      );
    const result = await watch(
      () => {
        if (
          all(modal).length ||
          outage() ||
          /submission failed|registration failed|not submitted|submission rejected/i.test(
            body(),
          )
        )
          return "review";
        if (
          success.test(body()) &&
          correctTerm() &&
          !cartCodes().size &&
          !dropCodes().length &&
          adds.every((c) => registeredCodes().has(c)) &&
          drops.every((c) => !registeredCodes().has(c))
        )
          return "verified";
      },
      15000,
      () => b.click(),
    );
    if (result !== "verified")
      return pause(
        "Submission unverified. Check Pulse submissions before restarting.",
      );
    return send("verified", "Pulse confirmed the batch.", { adds, drops });
  }

  async function run({ run, live, list, only, autoSubmit, confirmed = [] }) {
    const send = (type, text, code) =>
      chrome.runtime.sendMessage({ run, type, text, code });
    try {
      const priorityRun = live && list.length > 0;
      const auto = priorityRun && autoSubmit === true;
      const accounted = (code) =>
        auto && (confirmed.includes(code) || registeredCodes().has(code));
      const hasDrop = () =>
        !auto && /\b(pending drop|will drop|undo drop)\b/i.test(body());
      const remaining = () =>
        list.filter((code) => !inCart(code) && !accounted(code));
      const report = () => {
        if (hasDrop() || !ready())
          return send("pause", "Check the basket, pending drops and dialogs.");
        if (auto && cartCodes().size) return submitBatch(send);
        if (auto && dropPattern.test(body()) && !remaining().length)
          return send("pause", "Review pending drops without an addition.");
        const missing = remaining();
        return missing.length
          ? send(
              "progress",
              list.length -
                missing.length +
                "/" +
                list.length +
                (auto ? " registered. Retrying " : " in cart. Retrying ") +
                missing.join(", "),
            )
          : send(
              "end",
              "All " +
                list.length +
                (auto
                  ? " priorities registered."
                  : " priorities in cart. Nothing submitted."),
            );
      };
      if (priorityRun && hasDrop())
        return send("pause", "Review the pending drop before restarting.");
      const status = gate(priorityRun);
      const pending = () =>
        cartCodes().size > 0 ||
        /\b(pending drop|will drop|pending changes? will)\b/i.test(body());
      if (status) {
        if (!priorityRun && pending())
          return send(
            "pause",
            "Review pending cart changes before refreshing.",
          );
        return send(...status.split("|"));
      }
      if (!(await send("window", "open"))) return;
      if (!ready())
        return send(
          "pause",
          "Select Creative Arts and Regular and close open dialogs.",
        );
      if (priorityRun && !remaining().length) return await report();
      const order = new Set(list);
      if (!only)
        for (const prefix of ["LA", "CA"])
          for (let n = 1; n <= 5; n++)
            for (const r of rows())
              if (r.code.startsWith(prefix + n) && r.button) order.add(r.code);
      const candidates = [...order].filter(
        (c) => !inCart(c) && !accounted(c) && button(c),
      );
      if (!(await send("matches", candidates.join(", ")))) return;
      if (priorityRun && !candidates.length) return await report();
      if (!live || !candidates.length)
        return send(
          pending() ? "end" : "done",
          candidates.length
            ? "Preview • " + candidates.join(", ")
            : "No matching Add buttons.",
        );
      const unresolved = new Map();
      for (const code of order) {
        if (priorityRun && !remaining().length) break;
        if (!ready() || (priorityRun && hasDrop()) || (auto && gate(true)))
          return send(
            "pause",
            "Check the basket, semester or open dialog before continuing.",
          );
        if (inCart(code) || accounted(code)) continue;
        // Pulse can temporarily disable all Add controls during a cart update.
        if (!button(code) && candidates.includes(code))
          await watch(
            () => inCart(code) || button(code) || all(modal).length,
            1800,
          );
        if (inCart(code) || !button(code)) continue;
        if (!(await send("action", "Checking Add for " + code))) return;
        const b = button(code);
        if (!b || inCart(code) || accounted(code)) continue;
        if (!ready() || (priorityRun && hasDrop()) || (auto && gate(true)))
          return send("pause", "Page changed. Review the cart.");
        const result = await attempt(code, b);
        if (result !== "In cart") unresolved.set(code, result);
        if (!(await send("result", code + " • " + result))) return;
        for (let i = 0; i < 20 && all(modal).length; i++) await wait(100);
      }
      const queued = [...unresolved]
        .filter(([, result]) => result.startsWith("Queued"))
        .map(([code]) => code);
      if (queued.length) await watch(() => queued.every(inCart), 2500);
      for (const [code, result] of unresolved) {
        if (inCart(code)) {
          if (!(await send("result", code + " • In cart"))) return;
        } else if (result.startsWith("Queued")) {
          if (
            !(await send(
              "result",
              code + " • Pulse queued it, cart still unconfirmed",
            ))
          )
            return;
        }
      }
      if (priorityRun) return await report();
      return send(
        "end",
        "Add pass finished. Review the cart. Nothing submitted.",
      );
    } catch {
      await send("pause", "Page check interrupted. Review the cart.");
    }
  }
  globalThis.pulseListener = (m, s, reply) => {
    if (!m.run || s.tab || m.addOnly !== true) return;
    reply(true);
    void run(m);
  };
  chrome.runtime.onMessage.addListener(globalThis.pulseListener);
})();
