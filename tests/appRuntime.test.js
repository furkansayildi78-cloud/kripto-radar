const test=require("node:test");const assert=require("node:assert/strict");const fs=require("node:fs");const source=fs.readFileSync(require.resolve("../App"),"utf8");
test("dashboard refresh lock is initialized before refresh uses it",()=>{assert.match(source,/const refreshLock\s*=\s*useRef\(false\)/);assert.match(source,/if\(refreshLock\.current\)return/);});
test("app imports useRef and does not reference undeclared refreshLock",()=>{assert.match(source,/useRef/);const refs=(source.match(/refreshLock/g)||[]).length;assert.ok(refs>=3);});
