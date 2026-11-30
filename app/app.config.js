const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

function readRootEnvKey(name) {
  try {
    const rootEnv = path.resolve(__dirname, "..", ".env");
    if (!fs.existsSync(rootEnv)) return "";
    const parsed = dotenv.parse(fs.readFileSync(rootEnv));
    return (parsed[name] || "").trim();
  } catch {
    return "";
  }
}

module.exports = ({ config }) => {
  const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY?.trim();
  const googleMapsApiKey =
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() || readRootEnvKey("EXPO_PUBLIC_GOOGLE_MAPS_API_KEY");

  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON?.trim();
  return {
    ...config,
    ...(googleServicesFile && { android: { ...config.android, googleServicesFile } }),
    ...(androidMapsKey && {
      plugins: [...(config.plugins ?? []), ["react-native-maps", { androidGoogleMapsApiKey: androidMapsKey }]],
    }),
    extra: {
      ...config.extra,
      ...(googleMapsApiKey && { googleMapsApiKey }),
      ...(androidMapsKey && { androidGoogleMapsConfigured: true }),
      ...(googleServicesFile && { androidDeviceAlertsConfigured: true }),
    },
  };
};
