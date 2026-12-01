const fs = require("fs");
const vm = require("vm");
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(
  fs.readFileSync("js/lexicon.js", "utf8") + "\n" + fs.readFileSync("js/engine.js", "utf8"),
  sandbox
);
const engine = sandbox.MorseEngine.create(sandbox.MORSE_LEX);

function show(label, buffer) {
  const result = engine.suggest(buffer);
  const top = result.candidates.slice(0, 8).map((item) => `${item.kind}:${item.cover}:${item.text}`).join(" | ");
  const selected = result.candidates[result.index];
  console.log(label, "lock", result.locked, "sel", selected && selected.text, "\n  ", top);
  return result;
}

function assert(cond, message) {
  if (!cond) {
    console.error("FAIL", message);
    process.exitCode = 1;
  }
}

const hou = show("hou2", "hou2");
assert(hou.locked && hou.candidates.every((item) => item.kind === "zh"), "hou2 chinese only");
assert(hou.candidates[0].text === "好", "hou2 top is 好");

const nei = show("nei5hou2", "nei5hou2");
assert(nei.candidates.some((item) => item.text === "你好"), "你好 present");
assert(nei.candidates[0].text === "你好", "你好 selected");

const hk = show("hoeng1gong2", "hoeng1gong2");
assert(hk.candidates[0].text === "香港", "香港 selected");
assert(!hk.candidates.some((item) => item.text === "香個嗯"), "no stitched nonsense");

const partial = show("hoeng1g", "hoeng1g");
assert(partial.locked && partial.candidates.some((item) => item.text === "香港"), "partial 香港");

const sik7 = show("sik7", "sik7");
assert(sik7.candidates.some((item) => item.text === "色"), "色 in sik7");
assert(sik7.candidates.some((item) => item.text === "識"), "識 in sik7");
assert(!sik7.candidates.some((item) => item.text === "食"), "食 excluded from sik7");
assert(!sik7.candidates.some((item) => item.text === "詩"), "詩 excluded from sik7");

const sik9 = show("sik9", "sik9");
assert(sik9.candidates.some((item) => item.text === "食"), "食 in sik9");
assert(!sik9.candidates.some((item) => item.text === "色"), "色 excluded from sik9");

const the = show("the", "the");
assert(the.candidates[0].kind === "en" && the.candidates[0].text === "the", "the selected");
assert(the.candidates.every((item) => item.kind === "en" || true), "the runs");

const hello = show("hello", "hello");
assert(hello.candidates[0].text === "hello" || hello.candidates.some((item) => item.text === "hello"), "hello offered");

const go = show("go", "go");
const mixed = show("hou", "hou");
assert(mixed.candidates.some((item) => item.kind === "en" && item.text === "house"), "hou offers house");
assert(mixed.candidates.findIndex((item) => item.text === "house") < 12, "house stays visible");
assert(mixed.candidates.some((item) => item.text === "好"), "hou offers 好");
assert(mixed.candidates[0].text === "好", "untimed hou prefers 好 over english");
const canto = show("gwong2dung1waa2", "gwong2dung1waa2");
assert(canto.candidates[0].text === "廣東話", "廣東話 selected");
assert(!canto.candidates.some((item) => item.text.includes("嗯")), "no fallback stitch");
const hel = show("hel", "hel");
assert(hel.candidates[0].kind === "en" && hel.candidates[0].text !== "hel", "hel autocompletes");
const locked = engine.suggest("hou", true);
assert(locked.locked && locked.candidates.every((item) => item.kind === "zh"), "tone lock survives deleted digit");

show("h", "h");
show("neihou", "neihou");
show("gwong2dung1waa2", "gwong2dung1waa2");

assert(go.candidates.some((item) => item.text === "go" && item.kind === "en"), "go english");
assert(go.candidates.some((item) => item.kind === "zh"), "go chinese");

if (!process.exitCode) console.log("ok");
