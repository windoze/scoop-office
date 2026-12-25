// A connection represents one task on one open document. Capabilities are
// granted by the embedder. Never put the worker key or the session on a port.
export function textConnections({ call, diagnose, apply, blocked, version }) {
  let epoch = 0,
    documentId = crypto.randomUUID();
  function revoke(reset = false) {
    ++epoch;
    if (reset) documentId = crypto.randomUUID();
    if (!reset) call("author", "revoke", [], "{}").catch(() => {});
  }
  async function connect(source, access = {}) {
    const actor = source?.actor,
      owner = epoch,
      task = crypto.randomUUID();
    if (typeof actor !== "string" || !actor || actor === "local" || blocked()) throw Error("NoPermission");
    if (
      access.selection !== true &&
      access.document !== true &&
      !(
        Number.isSafeInteger(access.from) &&
        Number.isSafeInteger(access.to) &&
        access.from >= 0 &&
        access.from <= access.to
      )
    )
      throw Error("InvalidRange");
    const review = access.review === true,
      instance = documentId,
      handle = crypto.randomUUID();
    const decisions = [],
      settled = new Set();
    let reviewVersion = 0;
    let open = true;
    const disconnected = () => !open || epoch !== owner;
    async function request(action, body = {}) {
      if (disconnected()) return { code: "Disconnected" };
      if (blocked() && action !== "cancel") return { code: "Busy" };
      const value = await call("author", action, [], JSON.stringify({ ...body, task }));
      if (epoch !== owner) return { code: "Disconnected" };
      if (value.generation) apply(value, false, false);
      const data = JSON.parse(value.source);
      if (data.ref) data.ref = handle + "/" + data.ref;
      if (
        ["Rejected", "Accepted", "Refresh"].includes(data.code) &&
        data.request !== undefined &&
        !settled.has(data.request)
      ) {
        settled.add(data.request);
        const row = { ...data, reviewVersion: ++reviewVersion };
        decisions.push(row);
        if (decisions.length > 256) settled.delete(decisions.shift().request);
        if (access.onReview)
          queueMicrotask(() => {
            if (!disconnected()) access.onReview({ ...row });
          });
      }
      return { ...data, documentId: instance, taskId: handle };
    }
    const init = await request("bind", {
      actor,
      selection: access.selection === true,
      from: access.from,
      to: access.to,
      suggest: access.suggest === true,
      write: access.write === true,
    });
    if (init.code !== "OK") throw Error(init.code);
    const target = (ref) => {
      const id = ref?.ref ?? ref;
      if (typeof id !== "string" || !id.startsWith(handle + "/")) return -1;
      const n = Number(id.slice(handle.length + 1));
      return Number.isSafeInteger(n) ? n : -1;
    };
    const plan = (action, requestId, writes, reads = [], group = "") => {
      if (!Array.isArray(writes) || !Array.isArray(reads) || !Number.isSafeInteger(requestId))
        return Promise.resolve({ code: "InvalidRange" });
      return request(action, {
        request: requestId,
        group,
        writes: writes.map((w) => ({ ref: target(w?.ref), text: w?.text })),
        reads: reads.map(target),
      });
    };
    async function layout(ref, proposed, image = false, page = 0) {
      const result = proposed
        ? await plan("preview", 0, proposed.writes, proposed.reads)
        : await request("locate", { ref: target(ref) });
      if (!result.patches && !result.range) return result;
      const [from, to] = result.range ?? [
        Math.min(...result.patches.map((x) => x.from)),
        Math.max(...result.patches.map((x) => x.to)),
      ];
      const generation = version();
      try {
        const data = await diagnose({
          revision: result.revision,
          from,
          to,
          image,
          page,
          patches: result.patches ?? [],
        });
        if (disconnected()) return { code: "Disconnected" };
        if (generation !== version()) return { code: "Refresh" };
        return {
          ...JSON.parse(data.source),
          documentId: instance,
          generation,
          ...(image ? { png: data.bytes } : {}),
        };
      } catch (e) {
        return { code: "Refresh", reason: e.message };
      }
    }
    const decide = (n, accept) =>
      review
        ? request(accept ? "accept" : "reject", { request: n })
        : Promise.resolve({ code: "NoPermission" });
    return Object.freeze({
      read: () => request("read"),
      find: (query) => request("find", { query }),
      visible: (base, from, to) => request("visible", { base, from, to }),
      locate: (ref) => request("locate", { ref: target(ref) }),
      events: (base) => request("events", { base }),
      preview: (writes, reads) => plan("preview", 0, writes, reads),
      geometry: (ref) => layout(ref),
      image: (ref, page = 0) => layout(ref, null, true, page),
      reviews: (after = 0) =>
        disconnected()
          ? { code: "Disconnected" }
          : !Number.isSafeInteger(after) || after < reviewVersion - decisions.length || after > reviewVersion
            ? { code: "HistoryExpired" }
            : { reviewVersion, events: structuredClone(decisions.filter((d) => d.reviewVersion > after)) },
      compare: (writes, reads) => layout(null, { writes, reads }),
      suggest: (...args) => plan("suggest", ...args),
      submit: (...args) => plan("submit", ...args),
      status: (n) => request("status", { request: n }),
      accept: (n) => decide(n, true),
      reject: (n) => decide(n, false),
      cancel() {
        const result = request("cancel");
        open = false;
        return result;
      },
    });
  }
  return { connect, revoke };
}
