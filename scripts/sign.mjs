import { sign } from "@electron/osx-sign";
import { resolve } from "node:path";

const [app, keychain, identity] = process.argv.slice(2);
if (!app || !keychain || !identity?.startsWith("Developer ID Application:")) {
  throw new Error("Expected app path, isolated keychain and Developer ID Application identity");
}
await sign({
  app:resolve(app), platform:"darwin", type:"distribution", identity, keychain,
  preAutoEntitlements:false, preEmbedProvisioningProfile:false,
  optionsForFile: () => ({ hardenedRuntime:true, entitlements:resolve("packaging/entitlements.plist") })
});
