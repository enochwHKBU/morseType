const MORSE = {
  ".-": "a", "-...": "b", "-.-.": "c", "-..": "d", ".": "e", "..-.": "f",
  "--.": "g", "....": "h", "..": "i", ".---": "j", "-.-": "k", ".-..": "l",
  "--": "m", "-.": "n", "---": "o", ".--.": "p", "--.-": "q", ".-.": "r",
  "...": "s", "-": "t", "..-": "u", "...-": "v", ".--": "w", "-..-": "x",
  "-.--": "y", "--..": "z",
  "-----": "0", ".----": "1", "..---": "2", "...--": "3", "....-": "4",
  ".....": "5", "-....": "6", "--...": "7", "---..": "8", "----.": "9",
  ".-.-.-": ".", "--..--": ",", "..--..": "?", "-.-.--": "!", "-....-": "-",
  "---...": ":", "-.-.-.": ";", ".----.": "'", "-..-.": "/", "-.--.-": ")"
};

const PREFIXES = new Set();
for (const code of Object.keys(MORSE)) {
  let grown = "";
  for (const mark of code) {
    grown += mark;
    PREFIXES.add(grown);
  }
}

const DIT_MS = 200;
const GAP_MS = 700;
const out = document.querySelector("#out");
const preedit = document.querySelector("#preedit");
const candidatesEl = document.querySelector("#candidates");
const chosenEl = document.querySelector("#chosen");
const lamp = document.querySelector("#lamp");
const morseRead = document.querySelector("#morse-read");
const modeLabel = document.querySelector("#mode-label");
const tonesEl = document.querySelector("#tones");
const voiceBtn = document.querySelector("#voice");
const slate = document.querySelector("#slate");
const toast = document.querySelector("#toast");
const pearl = document.querySelector("#pearl");

const engine = globalThis.MorseEngine.create(globalThis.MORSE_LEX);
const state = {
  buffer: "",
  morse: "",
  index: 0,
  toneLock: false,
  voice: false,
  gap: 0,
  downAt: 0,
  list: []
};

function load() {
  try {
    state.voice = localStorage.getItem("tidekey-voice") === "1";
    out.value = localStorage.getItem("tidekey-text") || "";
  } catch (_) { /* private mode */ }
  autoBox.checked = state.voice;
}

function glyphs(code) {
  return code.replaceAll(".", "·").replaceAll("-", "−");
}

function saveText() {
  try { localStorage.setItem("tidekey-text", out.value); } catch (_) {}
}

function flash(long) {
  lamp.classList.add("flash");
  setTimeout(() => lamp.classList.remove("flash"), long ? 280 : 90);
}

function armGap() {
  clearTimeout(state.gap);
  state.gap = setTimeout(finishMorse, GAP_MS);
}

function pushSymbol(mark) {
  state.morse += mark;
  flash(mark === "-");
  armGap();
  render();
}

function finishMorse() {
  clearTimeout(state.gap);
  const code = state.morse;
  if (!code) return false;
  state.morse = "";
  const ch = MORSE[code];
  if (!ch) {
    morseRead.classList.add("bad");
    render();
    return false;
  }
  if (/[a-z]/.test(ch)) state.buffer += ch;
  else if (/[1-9]/.test(ch)) applyTone(ch);
  else if (ch === "0") out.value += "0";
  else out.value += ch;
  state.index = 0;
  saveText();
  render();
  return true;
}

function applyTone(digit) {
  if (!state.buffer) {
    out.value += digit;
    saveText();
    return;
  }
  if (!/[a-z1-9]$/.test(state.buffer)) return;
  if (/[1-9]$/.test(state.buffer)) state.buffer = state.buffer.slice(0, -1) + digit;
  else state.buffer += digit;
  state.toneLock = true;
}

function backspace(event) {
  if (state.morse) {
    event.preventDefault();
    state.morse = state.morse.slice(0, -1);
    armGap();
    render();
    return;
  }
  if (state.buffer) {
    event.preventDefault();
    state.buffer = state.buffer.slice(0, -1);
    if (!state.buffer) state.toneLock = false;
    state.index = 0;
    render();
    return;
  }
  if (event.target !== out) {
    event.preventDefault();
    out.value = out.value.slice(0, -1);
    saveText();
  }
}

function move(step) {
  if (!state.list.length) return;
  state.index = (state.index + step + state.list.length) % state.list.length;
  render();
}

function confirmCurrent() {
  const pending = state.morse.length > 0;
  if (pending && !finishMorse()) return;
  const result = suggestion();
  if (!result.candidates.length) return;
  commit(result.candidates[pending ? 0 : Math.min(state.index, result.candidates.length - 1)]);
}

function commit(item) {
  if (!item) return;
  if (item.kind === "en") {
    if (out.value && !/\s$/.test(out.value)) out.value += " ";
    out.value += item.text + " ";
  } else {
    out.value += item.text;
  }
  state.buffer = "";
  state.morse = "";
  state.toneLock = false;
  state.index = 0;
  saveText();
  if (state.voice) speak(item.text);
  render();
}

const tts = window.speechSynthesis;
const isCantonese = (voice) => /zh[-_]?HK|yue|cantonese|hong\s?kong|粵|粤|香港/i.test(voice.lang + " " + voice.name);
const isChinese = (voice) => /^(zh|yue|cmn)/i.test(voice.lang) || /chinese|中文|國語|普通話/i.test(voice.name);
const isEnglish = (voice) => /^en/i.test(voice.lang);
const enSelect = document.querySelector("#voice-en");
const yueSelect = document.querySelector("#voice-yue");
const autoBox = document.querySelector("#auto");
const voiceNote = document.querySelector("#voice-note");
const PICK_KEY = { en: "morsetype-voice-en", yue: "morsetype-voice-yue" };

function fillSelect(select, groups, saved) {
  select.replaceChildren();
  const auto = new Option("自動 Auto", "");
  select.append(auto);
  for (const [label, list] of groups) {
    if (!list.length) continue;
    const group = document.createElement("optgroup");
    group.label = label;
    for (const voice of list) {
      group.append(new Option(voice.name + " · " + voice.lang, voice.voiceURI));
    }
    select.append(group);
  }
  select.value = [...select.options].some((option) => option.value === saved) ? saved : "";
}

function readSaved(key) {
  try { return localStorage.getItem(key) || ""; } catch (_) { return ""; }
}

function loadVoices() {
  if (!tts) return;
  const all = tts.getVoices();
  const english = all.filter(isEnglish);
  const cantonese = all.filter(isCantonese);
  const otherChinese = all.filter((voice) => isChinese(voice) && !isCantonese(voice));
  fillSelect(enSelect, [["English", english]], readSaved(PICK_KEY.en));
  fillSelect(yueSelect, [
    ["廣東話 Cantonese", cantonese],
    ["其他中文 Other Chinese (Mandarin, may mispronounce)", otherChinese]
  ], readSaved(PICK_KEY.yue));
  if (!all.length) return;
  if (!cantonese.length) {
    voiceNote.hidden = false;
    voiceNote.textContent = "這部電腦沒有廣東話語音，中文會用其他中文語音讀出（讀音可能偏普通話）。"
      + " No Cantonese voice is installed on this device. Add one in your system's speech settings (e.g. Chinese (Hong Kong)), then reload.";
  } else {
    voiceNote.hidden = true;
  }
}

function pickVoice(kind) {
  const all = tts.getVoices();
  const saved = (kind === "zh" ? yueSelect : enSelect).value;
  if (saved) {
    const chosen = all.find((voice) => voice.voiceURI === saved);
    if (chosen) return chosen;
  }
  if (kind === "zh") {
    return all.find((voice) => isCantonese(voice) && /zh[-_]?HK/i.test(voice.lang))
      || all.find(isCantonese)
      || all.find(isChinese)
      || null;
  }
  return all.find((voice) => /^en[-_]US/i.test(voice.lang)) || all.find(isEnglish) || null;
}

function chunks(text, limit) {
  const pieces = text.match(/[^。！？!?.\n，,；;]+[。！？!?.\n，,；;]*/g) || [text];
  const out = [];
  let line = "";
  for (const piece of pieces) {
    if (line && (line + piece).length > limit) {
      out.push(line);
      line = "";
    }
    line += piece;
  }
  if (line) out.push(line);
  return out;
}

function stopSpeaking() {
  if (!tts) return;
  tts.cancel();
  voiceBtn.classList.remove("speaking");
}

function speak(text) {
  if (!tts || !text || !text.trim()) return false;
  const runs = text.match(/[\p{Script=Han}]+|[^\p{Script=Han}]+/gu) || [];
  const parts = [];
  for (const run of runs) {
    const kind = /\p{Script=Han}/u.test(run) ? "zh" : "en";
    if (kind === "en" && !/[\p{L}\p{N}]/u.test(run)) continue;
    for (const piece of chunks(run, 160)) parts.push({ text: piece, kind });
  }
  if (!parts.length) return false;
  tts.cancel();
  let left = parts.length;
  const done = () => {
    left -= 1;
    if (left <= 0) voiceBtn.classList.remove("speaking");
  };
  voiceBtn.classList.add("speaking");
  for (const part of parts) {
    const utter = new SpeechSynthesisUtterance(part.text);
    const voice = pickVoice(part.kind);
    if (voice) {
      utter.voice = voice;
      utter.lang = voice.lang;
    } else {
      utter.lang = part.kind === "zh" ? "zh-HK" : "en-US";
    }
    utter.rate = part.kind === "zh" ? 0.92 : 1;
    utter.onend = done;
    utter.onerror = done;
    tts.speak(utter);
  }
  return true;
}

function suggestion() {
  return engine.suggest(state.buffer, state.toneLock);
}

function render() {
  const result = suggestion();
  state.list = result.candidates;
  if (state.index >= state.list.length) state.index = 0;
  modeLabel.textContent = result.locked ? "粵語 · 只剩漢字" : "English · 粵拼";
  preedit.replaceChildren();
  if (!state.buffer && !state.morse) {
    const ghost = document.createElement("span");
    ghost.className = "ghost";
    ghost.textContent = "等待訊號… hold the key, or type . and -";
    preedit.append(ghost);
  } else {
    for (const ch of state.buffer) {
      const bit = document.createElement("span");
      bit.className = /[1-9]/.test(ch) ? "tone" : "letter";
      bit.textContent = ch;
      preedit.append(bit);
    }
    if (state.morse) {
      const live = document.createElement("span");
      live.className = "live" + (PREFIXES.has(state.morse) ? "" : " bad");
      live.textContent = glyphs(state.morse);
      preedit.append(live);
    }
  }
  morseRead.textContent = state.morse ? glyphs(state.morse) : "· −";
  morseRead.classList.toggle("bad", state.morse.length > 0 && !PREFIXES.has(state.morse));
  const current = state.list[state.index];
  chosenEl.textContent = current ? (current.kind === "zh" ? current.reading + "  →  " + current.text : "→  " + current.text) : "";
  candidatesEl.replaceChildren();
  state.list.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cand" + (item.kind === "en" ? " en" : "") + (index === state.index ? " on" : "");
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", index === state.index ? "true" : "false");
    const word = document.createElement("b");
    word.textContent = item.text;
    const note = document.createElement("span");
    note.textContent = item.kind === "zh" ? item.reading : item.cover === "spell" ? "as keyed" : "English";
    button.append(word, note);
    button.addEventListener("click", () => commit(item));
    candidatesEl.append(button);
  });
  const trailing = (state.buffer.match(/[1-9]$/) || [])[0];
  tonesEl.hidden = !/[a-z]/.test(state.buffer);
  for (const button of tonesEl.querySelectorAll("button")) {
    button.classList.toggle("on", button.dataset.tone === trailing);
  }
}

async function copyMessage() {
  const selected = out.selectionStart !== out.selectionEnd
    ? out.value.slice(out.selectionStart, out.selectionEnd)
    : "";
  const text = selected || String(window.getSelection()) || out.value;
  if (!text) {
    showToast("文稿是空的");
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
  } catch (_) {
    const helper = document.createElement("textarea");
    helper.value = text;
    document.body.append(helper);
    helper.select();
    document.execCommand("copy");
    helper.remove();
  }
  showToast("已複製  Copied");
  slate.classList.add("copied");
  setTimeout(() => slate.classList.remove("copied"), 1400);
}

let toastTimer = 0;
function showToast(text) {
  toast.textContent = text;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 1600);
}

function chart() {
  const grid = document.createElement("div");
  grid.className = "grid";
  const entries = Object.entries(MORSE).filter(([, value]) => /[a-z0-9.,?!]/.test(value));
  for (const [code, value] of entries) {
    const cell = document.createElement("div");
    cell.className = "cell";
    const name = document.createElement("b");
    name.textContent = /[a-z]/.test(value) ? value.toUpperCase() : value;
    const marks = document.createElement("span");
    marks.textContent = glyphs(code);
    cell.append(name, marks);
    grid.append(cell);
  }
  document.querySelector("#chart").append(grid);
}

function bubbles() {
  const field = document.querySelector("#bubbles");
  for (let index = 0; index < 18; index += 1) {
    const bubble = document.createElement("span");
    bubble.className = "bubble";
    const size = 8 + Math.round(Math.random() * 28);
    bubble.style.width = size + "px";
    bubble.style.height = size + "px";
    bubble.style.left = Math.round(Math.random() * 100) + "%";
    bubble.style.animationDuration = 9 + Math.random() * 16 + "s";
    bubble.style.animationDelay = -Math.random() * 20 + "s";
    field.append(bubble);
  }
}

document.addEventListener("keydown", (event) => {
  const key = event.key;
  if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === "c") {
    event.preventDefault();
    copyMessage();
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (key === "Tab") {
    if (!state.buffer && !state.morse) return;
    event.preventDefault();
    if (event.shiftKey) move(-1);
    else confirmCurrent();
    return;
  }
  if (key === "Escape") {
    event.preventDefault();
    state.buffer = "";
    state.morse = "";
    state.toneLock = false;
    state.index = 0;
    render();
    return;
  }
  if (key === "Backspace") {
    backspace(event);
    return;
  }
  if (key === "ArrowLeft" || key === "ArrowRight") {
    if (!state.buffer && !state.morse && event.target === out) return;
    event.preventDefault();
    move(key === "ArrowRight" ? 1 : -1);
    return;
  }
  if (key === "Enter") {
    if (!state.buffer && !state.morse) return;
    event.preventDefault();
    confirmCurrent();
    return;
  }
  if (key === " ") {
    event.preventDefault();
    if (event.repeat) return;
    if (event.shiftKey) {
      out.value += " ";
      saveText();
      return;
    }
    state.downAt = performance.now();
    pearl.classList.add("holding");
    lamp.classList.add("holding");
    return;
  }
  if (key === "." || key === "-") {
    event.preventDefault();
    pushSymbol(key === "." ? "." : "-");
    return;
  }
  if (/^[1-9]$/.test(key)) {
    event.preventDefault();
    finishMorse();
    applyTone(key);
    state.index = 0;
    render();
    return;
  }
  if (key === "0") {
    event.preventDefault();
    finishMorse();
    if (!state.buffer) out.value += "0";
    saveText();
    render();
    return;
  }
  if (/^[a-zA-Z]$/.test(key) && event.target !== out) {
    event.preventDefault();
    finishMorse();
    state.buffer += key.toLowerCase();
    state.index = 0;
    render();
  }
});

// A focused button would otherwise "click" itself on every space key-up.
document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button && event.detail === 0 && event.pointerType !== "mouse") {
    // keyboard-synthesised click (space/enter on a focused button): ignore
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);
document.addEventListener("pointerup", () => {
  const active = document.activeElement;
  if (active && active.tagName === "BUTTON") setTimeout(() => active.blur(), 0);
});

document.addEventListener("keyup", (event) => {
  if (event.key === " ") event.preventDefault();
  if (event.key !== " " || !state.downAt) return;
  const held = performance.now() - state.downAt;
  state.downAt = 0;
  pearl.classList.remove("holding");
  lamp.classList.remove("holding");
  pushSymbol(held >= DIT_MS ? "-" : ".");
});

pearl.addEventListener("pointerdown", (event) => {
  pearl.setPointerCapture(event.pointerId);
  state.downAt = performance.now();
  pearl.classList.add("holding");
  lamp.classList.add("holding");
});
pearl.addEventListener("pointerup", () => {
  if (!state.downAt) return;
  const held = performance.now() - state.downAt;
  state.downAt = 0;
  pearl.classList.remove("holding");
  lamp.classList.remove("holding");
  pushSymbol(held >= DIT_MS ? "-" : ".");
});
document.querySelector("#dit").addEventListener("click", () => pushSymbol("."));
document.querySelector("#dah").addEventListener("click", () => pushSymbol("-"));
tonesEl.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  finishMorse();
  applyTone(button.dataset.tone);
  state.index = 0;
  render();
});
voiceBtn.addEventListener("click", () => {
  if (!tts) {
    showToast("這個瀏覽器不支援朗讀  Speech not supported");
    return;
  }
  if (voiceBtn.classList.contains("speaking")) {
    stopSpeaking();
    return;
  }
  if (!speak(out.value)) showToast("文稿是空的  Nothing to read");
});
autoBox.addEventListener("change", () => {
  state.voice = autoBox.checked;
  try { localStorage.setItem("tidekey-voice", state.voice ? "1" : "0"); } catch (_) {}
  if (!state.voice) stopSpeaking();
  autoBox.blur();
});
for (const [select, key] of [[enSelect, PICK_KEY.en], [yueSelect, PICK_KEY.yue]]) {
  select.addEventListener("change", () => {
    try { localStorage.setItem(key, select.value); } catch (_) {}
    const sample = select === yueSelect ? "你好" : "Hello";
    speak(sample);
    select.blur();
  });
}
if (tts) {
  loadVoices();
  tts.addEventListener("voiceschanged", loadVoices);
}
document.querySelector("#copy").addEventListener("click", copyMessage);
document.querySelector("#clear").addEventListener("click", () => {
  out.value = "";
  saveText();
});
out.addEventListener("input", saveText);
window.addEventListener("blur", () => {
  state.downAt = 0;
  pearl.classList.remove("holding");
  lamp.classList.remove("holding");
});

bubbles();
chart();
load();
render();
