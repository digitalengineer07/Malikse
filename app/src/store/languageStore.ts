/**
 * MalikSe — Language Store (English + Hindi) with persistent storage.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type Language = "en" | "hi";

interface LanguageStore {
  language: Language;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
}

let pendingWrite = Promise.resolve();

const languageStorage = createJSONStorage(() => ({
  getItem: (key: string) => {
    if (Platform.OS === "web") {
      try {
        return Promise.resolve(typeof localStorage !== "undefined" ? localStorage.getItem(key) : null);
      } catch {
        return Promise.resolve(null);
      }
    }
    return AsyncStorage.getItem(key).catch(() => null);
  },
  setItem: (key: string, value: string) => {
    if (Platform.OS === "web") {
      try {
        if (typeof localStorage !== "undefined") localStorage.setItem(key, value);
      } catch {}
      return Promise.resolve();
    }
    pendingWrite = pendingWrite.then(() => AsyncStorage.setItem(key, value)).catch(() => {});
    return pendingWrite;
  },
  removeItem: (key: string) => {
    if (Platform.OS === "web") {
      try {
        if (typeof localStorage !== "undefined") localStorage.removeItem(key);
      } catch {}
      return Promise.resolve();
    }
    return AsyncStorage.removeItem(key).catch(() => {});
  },
}));

export const useLanguageStore = create<LanguageStore>()(
  persist(
    (set, get) => ({
      language: "en",
      setLanguage: (language) => set({ language }),
      toggleLanguage: () => set({ language: get().language === "en" ? "hi" : "en" }),
    }),
    {
      name: "malikse-language-v1",
      storage: languageStorage,
      partialize: state => ({ language: state.language }),
      skipHydration: true,
    }
  )
);

let hydration: Promise<void> | undefined;
export function hydrateLanguage(): Promise<void> {
  return (hydration ??= Promise.resolve(useLanguageStore.persist.rehydrate()).then(() => {}));
}
