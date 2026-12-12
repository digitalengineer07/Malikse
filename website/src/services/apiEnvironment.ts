const productionApi = "https://server.malikse.com";

export const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? "http://localhost:5000" : productionApi);

// Older sessions on the live website already belong to its default API.
export const canRestoreUnscopedSession =
  apiBaseUrl === productionApi &&
  typeof location !== "undefined" &&
  /^(www\.)?malikse\.com$/i.test(location.hostname);
