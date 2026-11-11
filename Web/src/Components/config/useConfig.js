import appConfig from "./appConfig";

/** The app's settings (server address, entry key, name, logo). They are built into the app, so no file is loaded. */
export default function useConfig() {
  return appConfig;
}
