const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("app.js", "utf8");
const match = source.match(/function updateTimeGreeting\(\) \{[\s\S]*?\n\}/);
assert.ok(match, "shared application must define updateTimeGreeting");
const sandbox = {
  Date,
  t: (key) => key,
  escapeHtml: (value) => String(value),
  document: {
    querySelector: () => null,
    getElementById: () => null
  }
};
vm.runInNewContext(match[0], sandbox);

test("shared greeting safely does nothing when greeting elements are absent", () => {
  assert.doesNotThrow(() => sandbox.updateTimeGreeting());
});

test("shared greeting updates the standalone greeting elements", () => {
  const classes = { toggled: null, toggle(name, value) { this.toggled = [name, value]; } };
  const title = { innerHTML: "" };
  const subtitle = { textContent: "" };
  sandbox.document = {
    querySelector: () => ({ classList: classes }),
    getElementById: (id) => id === "timeGreetingTitle" ? title : id === "timeGreetingSub" ? subtitle : null
  };
  sandbox.updateTimeGreeting();
  assert.match(title.innerHTML, /<span>.*Title<\/span>/);
  assert.ok(subtitle.textContent.endsWith("Sub"));
});
