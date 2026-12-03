const { withAndroidManifest } = require("expo/config-plugins");

// Oyunun dikey kilitli olması Play Console'da "android.hardware.screen.portrait"
// özelliğini zorunlu sayılmasına yol açıyor. Bunu isteğe bağlı (required=false) yapar.
module.exports = function withOptionalPortrait(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const features = manifest["uses-feature"] ?? [];
    const name = "android.hardware.screen.portrait";

    const existing = features.find((f) => f.$ && f.$["android:name"] === name);
    if (existing) {
      existing.$["android:required"] = "false";
    } else {
      features.push({
        $: { "android:name": name, "android:required": "false" },
      });
    }

    manifest["uses-feature"] = features;
    return cfg;
  });
};
