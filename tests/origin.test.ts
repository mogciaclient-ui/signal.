import test from "node:test";
import assert from "node:assert/strict";
import { originCheck } from "../lib/auth";
test("local demo works with an existing production APP_URL, without weakening production origin checks", () => {
  const priorDemo = process.env.SIGNAL_DEMO,
    priorUrl = process.env.APP_URL;
  try {
    process.env.SIGNAL_DEMO = "1";
    process.env.APP_URL = "https://signal.example.com";
    assert.doesNotThrow(() =>
      originCheck(
        new Request("http://127.0.0.1:3100/api/ai/generate", {
          headers: { origin: "http://127.0.0.1:3100" },
        }),
      ),
    );
    assert.throws(() =>
      originCheck(
        new Request("http://127.0.0.1:3100/api/ai/generate", {
          headers: { origin: "https://foreign.example" },
        }),
      ),
    );
    process.env.SIGNAL_DEMO = "0";
    assert.throws(() =>
      originCheck(
        new Request("http://127.0.0.1:3100/api/ai/generate", {
          headers: { origin: "http://127.0.0.1:3100" },
        }),
      ),
    );
    assert.doesNotThrow(() =>
      originCheck(
        new Request("https://signal.example.com/api/ai/generate", {
          headers: { origin: "https://signal.example.com" },
        }),
      ),
    );
  } finally {
    if (priorDemo === undefined) delete process.env.SIGNAL_DEMO;
    else process.env.SIGNAL_DEMO = priorDemo;
    if (priorUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = priorUrl;
  }
});
