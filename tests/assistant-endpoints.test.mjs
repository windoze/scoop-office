import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { connection, ChatError } from "../app/web/web/assistant-chat.mjs";

const cases = JSON.parse(await readFile(
  new URL("../app/assistant/scoop.llm.compat/tests/endpoints.json", import.meta.url), "utf8",
));

test("Browser and launcher model routes match the native client", () => {
  for (const [address, protocol, auth, expected] of cases.valid) {
    const config = connection(address, "fixture", "", protocol, auth);
    assert.equal(config.endpoint, expected, address);
    assert.equal(connection(config.endpoint, "fixture", "", protocol, auth).endpoint, expected);
  }
});

test("Browser and launcher reject ambiguous addresses before adding any credentials", () => {
  for (const address of cases.invalid)
    assert.throws(() => connection(address, "fixture", ""), ChatError, address);
});
