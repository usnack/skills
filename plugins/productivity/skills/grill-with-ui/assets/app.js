const main = document.querySelector("main"),
  nav = document.querySelector("nav"),
  connection = document.querySelector("#connection");
const events = new EventSource("events");
let rounds = [],
  index = -1,
  finished = false,
  draft = [],
  busy = false;
const key = (n) => location.pathname + n;
const modes = { custom: "직접 제안", defer: "보류", explain: "설명 요청" };
function el(parent, tag, text, cls) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  parent.append(node);
  return node;
}
let renderer;
let diagramId = 0;
function loadMermaid() {
  return (renderer ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "mermaid.min.js";
    script.onerror = reject;
    script.onload = () => resolve(window.mermaid);
    document.head.append(script);
  }).then((api) => {
    api.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      htmlLabels: false,
      suppressErrorRendering: true,
      theme: "neutral",
      fontFamily: "system-ui, sans-serif",
    });
    return api;
  }));
}
async function diagram(parent, source) {
  const figure = el(parent, "div", null, "diagram");
  const details = el(figure, "details");
  const summary = el(details, "summary", "Mermaid 원문");
  el(details, "pre", source);
  try {
    const api = await loadMermaid();
    if (!figure.isConnected) return;
    const { svg } = await api.render("diagram-" + ++diagramId, source);
    const img = document.createElement("img");
    img.alt = "Mermaid 다이어그램. 아래에서 원문을 확인할 수 있습니다.";
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await img.decode();
    const width = Number(svg.match(/viewBox="([^"]+)"/)?.[1].split(/\s+/)[2]);
    if (width) {
      img.style.minWidth = Math.min(640, width * 0.8) + "px";
      img.style.maxWidth = width + "px";
    }
    figure.prepend(img);
  } catch {
    summary.textContent = "다이어그램을 표시할 수 없어 원문을 보여드립니다.";
    details.open = true;
  }
}
function formatted(parent, tag, text, cls) {
  const parts = text.split(/^[ \t]*```mermaid[ \t]*\r?\n([\s\S]*?)^[ \t]*```[ \t]*\r?$/gim);
  parts.forEach((part, i) => {
    if (i % 2) diagram(parent, part.trim());
    else if (part.trim()) el(parent, tag, part.trim(), cls);
  });
}
function button(parent, text, action, cls) {
  const b = el(parent, "button", text, cls);
  b.onclick = action;
  return b;
}
events.onerror = () =>
  (connection.textContent = finished ? "인터뷰 종료" : "재연결 중");
events.onmessage = (e) => {
  const state = JSON.parse(e.data);
  const next = state.rounds.length !== rounds.length;
  rounds = state.rounds;
  finished = state.finished;
  if (finished) events.close();
  connection.textContent = finished ? "인터뷰 종료" : "연결됨";
  if (!rounds.length) {
    if (finished) main.textContent = "인터뷰가 종료되었습니다.";
    return;
  }
  if (next) {
    index = rounds.length - 1;
    draft = rounds[index].questions.map((q) => ({
      id: q.id,
      status: "",
      note: "",
    }));
    try {
      draft = JSON.parse(localStorage.getItem(key(index))) || draft;
    } catch {}
    window.scrollTo(0, 0);
  }
  if (rounds.at(-1).answers || finished) {
    try {
      localStorage.removeItem(key(rounds.length - 1));
    } catch {}
  }
  render();
};
const complete = (a) => a.status && (a.status !== "custom" || a.note.trim());
function update() {
  try {
    localStorage.setItem(key(index), JSON.stringify(draft));
  } catch {
    connection.textContent = "임시 저장 불가";
  }
  const count = draft.filter(complete).length;
  document.querySelector("#progress").textContent =
    count + " / " + draft.length + " 응답";
  document.querySelector("#submit").disabled = busy || count !== draft.length;
}
async function submit() {
  if (busy) return;
  busy = true;
  update();
  try {
    const res = await fetch("answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ number: index + 1, answers: draft }),
    });
    if (!res.ok) throw Error(await res.text());
  } catch (e) {
    alert("제출 실패. " + e.message);
  } finally {
    busy = false;
    if (document.querySelector("#submit")) update();
  }
}
function render() {
  nav.replaceChildren();
  main.replaceChildren();
  el(nav, "small", "INTERVIEW");
  rounds.forEach((r, i) =>
    button(
      nav,
      (r.answers ? "✓ " : "") + "Round " + (i + 1) + "\n" + r.title,
      () => {
        index = i;
        render();
        window.scrollTo(0, 0);
      },
      index === i ? "current" : "",
    ),
  );
  const r = rounds[index];
  const locked = !!r.answers || finished;
  el(main, "small", "ROUND " + String(index + 1).padStart(2, "0"));
  el(main, "h1", r.title);
  if (finished) el(main, "p", "인터뷰가 종료되었습니다.", "notice");
  else if (r.answers && index === rounds.length - 1)
    el(
      main,
      "p",
      "답변을 제출했습니다. Codex가 검토하는 동안 이 탭을 열어 두세요.",
      "notice",
    );
  r.questions.forEach((q, i) => {
    const card = el(main, "section");
    el(card, "small", "Q" + (i + 1));
    formatted(card, "h2", q.prompt);
    if (q.context) formatted(card, "p", q.context);
    const a = (r.answers || draft)[i];
    if (locked) {
      el(
        card,
        "strong",
        a.status === "choose" ? a.label : modes[a.status] || "미응답",
      );
      if (a.note) el(card, "p", a.note);
      return;
    }
    const group = el(card, "div");
    function option(status, choice, title, detail) {
      const label = el(group, "label");
      const input = el(label, "input");
      input.type = "radio";
      input.name = "q" + i;
      input.checked = a.status === status && a.choice === choice;
      const content = el(label, "div");
      el(content, "strong", title);
      if (status === "choose" && choice === q.recommended)
        el(content, "b", "추천");
      if (detail) formatted(content, "p", detail);
      input.onchange = () => {
        Object.assign(a, { status, choice });
        update();
        if (status === "custom") note.focus();
      };
    }
    q.options.forEach((o, j) => option("choose", j, o.label, o.detail));
    formatted(card, "p", "추천 이유  —  " + q.reason, "reason");
    const actions = el(card, "div", null, "actions");
    for (const [status, title] of Object.entries(modes)) {
      option(status, undefined, title);
      actions.append(group.lastChild);
    }
    const note = el(card, "textarea");
    note.setAttribute("aria-label", "Q" + (i + 1) + " 추가 의견");
    note.placeholder =
      "조건이나 질문을 남겨 주세요. 직접 제안할 때는 내용을 입력해 주세요.";
    note.value = a.note;
    note.oninput = () => {
      a.note = note.value;
      update();
    };
  });
  if (locked) return;
  const bar = el(main, "footer");
  el(bar, "strong").id = "progress";
  button(bar, "남은 추천안 선택", () => {
    draft.forEach((a, i) => {
      if (!a.status && !a.note.trim())
        Object.assign(a, {
          status: "choose",
          choice: r.questions[i].recommended,
        });
    });
    render();
  });
  button(bar, "라운드 제출 →", submit, "primary").id = "submit";
  update();
}
