import http from "node:http";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import {
  readFileSync,
  writeFileSync,
  renameSync,
  mkdtempSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [command, dir] = process.argv.slice(2);
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
function save(file, obj) {
  writeFileSync(file + ".tmp", JSON.stringify(obj), { mode: 0o600 });
  renameSync(file + ".tmp", file);
}
function check(ok, message = "잘못된 입력") {
  if (!ok) throw Error(message);
}
const filled = (s) => typeof s === "string" && s.trim();
function validate(round) {
  check(
    filled(round.title) &&
      Array.isArray(round.questions) &&
      round.questions.length,
    "title, questions 필요",
  );
  const ids = new Set();
  for (const q of round.questions) {
    check(
      filled(q.id) && !ids.has(q.id) && filled(q.prompt) && filled(q.reason),
      "id 중복 또는 prompt, reason 누락",
    );
    ids.add(q.id);
    check(
      Array.isArray(q.options) &&
        q.options.length >= 2 &&
        q.options.every((o) => filled(o.label)) &&
        Number.isInteger(q.recommended) &&
        q.options[q.recommended],
      "선택지 또는 추천 인덱스 오류",
    );
  }
}
function results(round, answers) {
  check(Array.isArray(answers) && answers.length === round.questions.length);
  return round.questions.map((q, i) => {
    const { id, status, choice, note } = answers[i];
    check(id === q.id && typeof note === "string");
    if (status === "choose") {
      check(Number.isInteger(choice) && q.options[choice]);
      return { id, status, choice, label: q.options[choice].label, note };
    }
    check(
      ["custom", "defer", "explain"].includes(status) &&
        (status !== "custom" || filled(note)),
    );
    return { id, status, note };
  });
}
if (command === "ask" || command === "finish") {
  const { base, key } = read(join(dir, "connection.json"));
  check(/^http:\/\/127\.0\.0\.1:\d+$/.test(base));
  const round = command === "ask" ? read(0) : {};
  if (command === "ask") validate(round);
  const response = await fetch(base + "/" + key + "/" + command, {
    method: "POST",
    body: JSON.stringify(round),
    headers: { "content-type": "application/json" },
  });
  const value = await response.text();
  check(response.ok, value);
  if (command === "ask") {
    const file = join(dir, "answer-" + Number(value) + ".json");
    console.error("Round " + value + " 대기 중");
    while (!existsSync(file)) {
      await sleep(500);
      if (existsSync(join(dir, "closed"))) throw Error("세션 종료");
    }
    console.log(JSON.stringify(read(file)));
  }
} else if (command === "start") {
  const folder = mkdtempSync(join(tmpdir(), "grill-"));
  const token = () => randomBytes(24).toString("hex");
  const key = token(),
    path = "/" + token() + "/";
  const clients = new Set(),
    rounds = [];
  let base,
    finished = false,
    timer;
  const state = () => JSON.stringify({ rounds, finished });
  function broadcast() {
    for (const client of clients) client.write("data: " + state() + "\n\n");
    clearTimeout(timer);
    timer = setTimeout(close, finished ? 30000 : 7200000);
  }
  function close() {
    clearTimeout(timer);
    save(join(folder, "closed"), true);
    for (const client of clients) client.end();
    server.close();
    server.closeAllConnections();
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    );
    try {
      check(
        "http://" + req.headers.host === base &&
          (!req.headers.origin || req.headers.origin === base),
      );
      const route = req.url;
      if (req.method === "GET" && route.startsWith(path)) {
        const file = route.slice(path.length) || "index.html";
        if (file === "events") {
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          clients.add(res);
          res.on("close", () => clients.delete(res));
          res.write("data: " + state() + "\n\n");
          return;
        }
        if (file === "mermaid.min.js") {
          res.writeHead(200, {
            "Content-Type": "text/javascript",
            "Content-Encoding": "gzip",
          });
          return res.end(readFileSync(new URL("../assets/mermaid.min.js.gz", import.meta.url)));
        }
        const type = new Map([
          ["index.html", "text/html"],
          ["app.js", "text/javascript"],
          ["style.css", "text/css"],
        ]).get(file);
        check(type);
        res.setHeader("Content-Type", type + "; charset=utf-8");
        return res.end(
          readFileSync(new URL("../assets/" + file, import.meta.url)),
        );
      }
      check(
        !finished &&
          req.method === "POST" &&
          req.headers["content-type"] === "application/json",
      );
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        check(body.length <= 1000000);
      }
      const data = JSON.parse(body);
      const active = rounds.at(-1);
      if (route === path + "answer") {
        check(
          active && !active.answers && data.number === rounds.length,
          "이미 제출했거나 지난 라운드입니다.",
        );
        const answers = results(active, data.answers);
        save(join(folder, "answer-" + rounds.length + ".json"), {
          number: rounds.length,
          answers,
        });
        active.answers = answers;
      } else if (route === "/" + key + "/ask") {
        check(!active || active.answers, "진행 중인 라운드가 있습니다.");
        validate(data);
        const round = { title: data.title, questions: data.questions };
        save(join(folder, "round-" + (rounds.length + 1) + ".json"), round);
        rounds.push(round);
      } else if (route === "/" + key + "/finish") {
        finished = true;
      } else throw Error("경로 오류");
      broadcast();
      res.end(String(rounds.length));
    } catch (e) {
      res.writeHead(400);
      res.end(e.message);
    }
  });
  server.listen(0, "127.0.0.1", () => {
    base = "http://127.0.0.1:" + server.address().port;
    save(join(folder, "connection.json"), { base, key });
    console.log(JSON.stringify({ folder, url: base + path }));
    broadcast();
    if (!process.argv.includes("--no-open")) {
      const [exe, ...args] =
        process.platform === "darwin"
          ? ["open"]
          : process.platform === "win32"
            ? ["explorer.exe"]
            : ["xdg-open"];
      execFile(exe, [...args, base + path], (err) => {
        if (err) console.error("위 URL을 직접 열어 주세요.");
      });
    }
  });
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
} else throw Error("start [--no-open] | ask DIR < round.json | finish DIR");
