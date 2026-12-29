/**
 * Central English / simple Hindi localization helpers shared across all MalikSe screens.
 */
import { useLanguageStore, type Language } from "../store/languageStore";
import { homeFeedBusyMessage } from "../services/homeRecommendations";

export type { Language };

/** Pick English or simple conversational Hindi text with optional `{key}` interpolation. */
export function tx(
  language: Language,
  english: string,
  hindi: string,
  params?: Record<string, string | number>
): string {
  const template = language === "hi" ? hindi : english;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    params[key] !== undefined ? String(params[key]) : `{${key}}`
  );
}

/** Reactive hook providing the active language and `tx` helper. */
export function useL() {
  const language = useLanguageStore(state => state.language);
  const setLanguage = useLanguageStore(state => state.setLanguage);
  const toggleLanguage = useLanguageStore(state => state.toggleLanguage);
  const isHi = language === "hi";
  const pick = (english: string, hindi: string, params?: Record<string, string | number>) =>
    tx(language, english, hindi, params);
  return { language, isHi, tx: pick, setLanguage, toggleLanguage };
}

const PROPERTY_TYPES: Record<string, [string, string]> = {
  flat: ["Apartment", "फ्लैट"],
  apartment: ["Apartment", "फ्लैट"],
  house: ["House", "घर"],
  land: ["Plot / Land", "ज़मीन / प्लॉट"],
  shop: ["Shop", "दुकान"],
  office: ["Office", "ऑफिस"],
  commercial: ["Commercial", "व्यावसायिक"],
};

export function localizePropertyType(type: string | undefined, language: Language): string {
  const key = String(type || "").toLowerCase();
  const entry = PROPERTY_TYPES[key];
  if (entry) return tx(language, entry[0], entry[1]);
  return type ? key.replace(/[_-]+/g, " ") : "";
}

const PROPERTY_STATUSES: Record<string, [string, string]> = {
  draft: ["Draft", "ड्राफ्ट"],
  queued: ["Queued", "प्रोसेस में"],
  pending: ["In review", "जांच जारी"],
  advisor_verified: ["Awaiting verifier", "अंतिम जांच बाकी"],
  correction_required: ["Corrections needed", "सुधार ज़रूरी"],
  rejected: ["Rejected", "अस्वीकृत"],
  verified: ["Verified · Published", "सत्यापित · प्रकाशित"],
  sold: ["Sold", "बिक चुकी है"],
};

export function localizePropertyStatus(status: string | undefined, language: Language): string {
  const key = String(status || "");
  const entry = PROPERTY_STATUSES[key];
  if (entry) return tx(language, entry[0], entry[1]);
  return key.replace(/[_-]+/g, " ");
}

const KYC_STATUSES: Record<string, [string, string]> = {
  approved: ["Approved", "मंज़ूर"],
  pending: ["Pending review", "जांच जारी"],
  correction_required: ["Corrections needed", "सुधार ज़रूरी"],
  rejected: ["Rejected", "अस्वीकृत"],
  not_submitted: ["Not submitted", "जमा नहीं हुआ"],
};

export function localizeKycStatus(status: string | undefined, language: Language): string {
  const key = String(status || "not_submitted");
  const entry = KYC_STATUSES[key];
  if (entry) return tx(language, entry[0], entry[1]);
  return key.replace(/[_-]+/g, " ");
}

const ROLES: Record<string, [string, string]> = {
  user: ["Client / Owner", "ग्राहक / मालिक"],
  agent: ["Agent", "एजेंट"],
  malikse: ["MalikSe Team", "MalikSe टीम"],
  advisor: ["Advisor", "एडवाइज़र"],
  verifier: ["Verifier", "वेरिफायर"],
  admin: ["Admin", "एडमिन"],
};

export function localizeRole(role: string | undefined, language: Language): string {
  const key = String(role || "").toLowerCase();
  const entry = ROLES[key];
  if (entry) return tx(language, entry[0], entry[1]);
  return key.replace(/[_-]+/g, " ");
}

const DEAL_STATUSES: Record<string, [string, string]> = {
  offered: ["Offer sent", "ऑफ़र भेजा गया"],
  countered: ["Counteroffer", "नया प्रस्ताव"],
  accepted: ["Accepted", "स्वीकृत"],
  rejected: ["Rejected", "अस्वीकृत"],
  token_paid: ["Token paid", "टोकन जमा"],
  completed: ["Deal completed", "डील पूरी हुई"],
  cancelled: ["Cancelled", "रद्द"],
  expired: ["Expired", "समाप्त"],
};

export function localizeDealStatus(status: string | undefined, language: Language): string {
  const key = String(status || "");
  const entry = DEAL_STATUSES[key];
  if (entry) return tx(language, entry[0], entry[1]);
  return key.replace(/[_-]+/g, " ");
}

const REVIEW_CHECKS: Record<string, [string, string]> = {
  ownership: ["Ownership information reviewed", "मालिकाना हक़ की जानकारी जांची गई"],
  location: ["Property location reviewed", "प्रॉपर्टी की लोकेशन जांची गई"],
  boundaries: ["Boundaries and access reviewed", "सीमा और रास्ते की जांच हुई"],
  area: ["Property area reviewed", "प्रॉपर्टी का क्षेत्रफल जांचा गया"],
  disclosures: ["Loans, disputes and possession reviewed", "लोन, विवाद और कब्ज़े की जानकारी जांची गई"],
  documentsReviewed: ["Available documents reviewed (uploads are optional)", "उपलब्ध कागज़ात जांचे गए (अपलोड वैकल्पिक हैं)"],
  advisorReport: ["Advisor report and inspection reviewed", "एडवाइज़र की रिपोर्ट और निरीक्षण की जांच हुई"],
};

export function localizeReviewCheck(key: string, language: Language): string {
  const entry = REVIEW_CHECKS[key];
  if (entry) return tx(language, entry[0], entry[1]);
  const readable = key.replace(/[_-]+/g, " ");
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}

const HISTORY_ACTIONS: Record<string, [string, string]> = {
  submit: ["Submitted", "जमा किया गया"],
  submitted: ["Submitted", "जमा किया गया"],
  claim: ["Claimed for review", "जांच के लिए लिया गया"],
  claimed: ["Claimed for review", "जांच के लिए लिया गया"],
  assign: ["Staff assigned", "स्टाफ नियुक्त किया गया"],
  assigned: ["Staff assigned", "स्टाफ नियुक्त किया गया"],
  approve: ["Approved", "मंज़ूर किया गया"],
  approved: ["Approved", "मंज़ूर किया गया"],
  correction: ["Corrections requested", "सुधार मांगा गया"],
  reject: ["Rejected", "अस्वीकार किया गया"],
  rejected: ["Rejected", "अस्वीकार किया गया"],
  publish: ["Published", "प्रकाशित किया गया"],
  sold: ["Marked as sold", "बिक्री पूरी हुई"],
};

export function localizeHistoryAction(action: string | undefined, language: Language): string {
  const key = String(action || "").toLowerCase();
  const entry = HISTORY_ACTIONS[key];
  if (entry) return tx(language, entry[0], entry[1]);
  const readable = key.replace(/[_-]+/g, " ");
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}

export function formatAppDate(value: string | undefined, language: Language, withTime = false): string {
  if (!value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  const locale = language === "hi" ? "hi-IN" : "en-IN";
  try {
    return withTime ? date.toLocaleString(locale) : date.toLocaleDateString(locale);
  } catch {
    return withTime ? date.toLocaleString("en-IN") : date.toLocaleDateString("en-IN");
  }
}

export function localizeHomeMessage(message: string | undefined, language: Language): string {
  if (!message) return "";
  if (language === "hi" && message === homeFeedBusyMessage) {
    return "अभी प्रॉपर्टी लिस्ट लोड होने में व्यस्त है। कृपया थोड़ी देर बाद फिर कोशिश करें।";
  }
  return message;
}
