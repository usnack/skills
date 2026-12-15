import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(
  new URL(
    "../plugins/productivity/skills/grill-with-ui/scripts/interview.mjs",
    import.meta.url,
  ),
);
function run(...args) {
  return spawn(process.execPath, [cli, ...args], {
    stdio: ["pipe", "pipe", "pipe"],
  });
}

test(
  "한 세션에서 라운드별 답변과 의견을 구분하고 잘못된 제출을 거절한다",
  { timeout: 10000 },
  async (t) => {
    const server = run("start", "--no-open");
    t.after(() => server.kill());
    const { folder, url } = JSON.parse((await once(server.stdout, "data"))[0]);
    const { base, key } = JSON.parse(
      readFileSync(join(folder, "connection.json")),
    );
    const post = (endpoint, value) =>
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value),
      });
    const q = {
      id: "q",
      prompt: "선택",
      options: [{ label: "A" }, { label: "B" }],
      recommended: 0,
      reason: "근거",
    };
    const round = { title: "검토", questions: [q] };
    const ask = base + "/" + key + "/ask";
    assert.equal(
      (await post(ask, { ...round, questions: [q, q] })).status,
      400,
    );
    for (const number of [1, 2]) {
      const child = run("ask", folder);
      t.after(() => child.kill());
      const output = once(child.stdout, "data");
      child.stdin.end(JSON.stringify(round));
      await once(child.stderr, "data");
      assert.equal((await post(ask, round)).status, 400);
      const send = (n, choice) =>
        post(url + "answer", {
          number: n,
          answers: [{ id: "q", status: "choose", choice, note: "의견" }],
        });
      assert.equal((await send(number - 1, 0)).status, 400);
      assert.equal((await send(number, 2)).status, 400);
      assert.equal((await send(number, 1)).status, 200);
      assert.equal((await send(number, 0)).status, 400);
      assert.deepEqual(JSON.parse((await output)[0]), {
        number,
        answers: [
          { id: "q", status: "choose", choice: 1, label: "B", note: "의견" },
        ],
      });
    }
    assert.equal((await post(base + "/" + key + "/finish", {})).status, 200);
    assert.equal((await post(ask, round)).status, 400);
  },
);
