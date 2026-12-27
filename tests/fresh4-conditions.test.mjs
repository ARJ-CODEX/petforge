import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read=(f)=>fs.readFileSync(new URL("../"+f,import.meta.url),"utf8");
test("asset name and SHA256SUMS match docs (versioned APK)",()=>{
 const ci=read(".github/workflows/android.yml"), pkg=JSON.parse(read("package.json"));
 for(const f of ["README.md","GUIDE.md","guide.js","release/RELEASE_NOTES.md"])
   assert.ok(read(f).includes(`PetForge-${pkg.version}-android.apk`),f);
 assert.match(ci,/--out "PetForge-\$\(node -p .*version.*\)-android\.apk"/);
 assert.match(ci,/sha256sum "PetForge-\$\(node -p .*version.*\)-android\.apk" > SHA256SUMS/);
 assert.match(ci,/PetForge-\*-android\.apk/);
 assert.doesNotMatch(ci,/PetForge-android\.apk/);
});
test("N1 photoInput scoped to photo field, not first file input",()=>{
 const app=read("app.js");
 assert.match(app,/data-photo-input/);
 assert.match(app,/querySelector\('\[data-photo-input\]'\)/);
 assert.doesNotMatch(app,/photoInput = form\.querySelector\('input\[type="file"\]'\)/);
});
test("Capacitor export timeout unblocks, late result ignored",()=>{
 const app=read("app.js");
 assert.match(app,/capTimeout = later\(\(\) => \{/);
 assert.match(app,/Export result unknown: PetForge did not hear back/);
 assert.match(app,/if \(capSettled \|\| !result\) return/);
 assert.match(app,/clearTimeout\(capTimeout\)/);
});
