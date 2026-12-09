import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const graph = new Map();
for (const dir of ["apps", "packages"])
  for (const name of readdirSync(dir)) {
    const p = JSON.parse(
      readFileSync(dir + "/" + name + "/package.json", "utf8"),
    );
    graph.set(
      p.name,
      Object.keys({ ...p.dependencies, ...p.devDependencies }).filter((x) =>
        x.startsWith("@aulentis/"),
      ),
    );
  }
function visit(name, path = []) {
  assert.ok(
    !path.includes(name),
    "Workspace cycle: " + [...path, name].join(" -> "),
  );
  assert.ok(graph.has(name), "Unknown workspace " + name);
  for (const dep of graph.get(name)) visit(dep, [...path, name]);
}
for (const name of graph.keys()) visit(name);
assert.deepEqual(graph.get("@aulentis/web").sort(), [
  "@aulentis/domain",
  "@aulentis/ui",
]);
assert.deepEqual(graph.get("@aulentis/domain"), []);
assert.deepEqual(graph.get("@aulentis/ui"), []);
assert.deepEqual(graph.get("@aulentis/contracts"), []);
assert.deepEqual(graph.get("@aulentis/runtime"), ["@aulentis/contracts"]);
console.log("Workspace boundaries OK");
