import { useCallback, useEffect, useState } from "react";
import api from "../services/authService";
import { errorMessage } from "./useStaff";

export type Account = {
  _id: string; name?: string; email?: string; mobile?: string; createdAt?: string;
  isVerifiedIdentity?: boolean; isSuspended?: boolean; kycStatus?: string; kycDocuments?: string[];
  kycDetails?: { fullName?: string; documentType?: string; documentNumberMasked?: string; documentLast4?: string;
    dateOfBirth?: string; district?: string; pincode?: string; address?: string };
  identityReview?: { notes?: string; reviewedAt?: string };
  deletionRequestedAt?: string;
};
export const filters = [
  ["all","All","all"], ["verified","Verified","verified"], ["no_kyc","No KYC","noKyc"],
  ["pending_kyc","Pending KYC","pending"], ["suspended","Suspended","suspended"],
] as const;
export type Filter = typeof filters[number][0];
export type Sort = "new" | "old" | "az";
type CountKey = typeof filters[number][2];
type Directory = { items: Account[]; total: number; page: number; counts: Record<CountKey, number> };
export type Decision = "approve" | "correction" | "reject" | "suspend" | "restore";
export const approved = (user: Account) => user.kycStatus === "approved" || user.isVerifiedIdentity === true;
export const PAGE_SIZE = 15;

const matchesFilter: Record<Filter, (user: Account) => boolean> = {
  all: () => true, verified: approved,
  no_kyc: user => !approved(user) && !user.kycDocuments?.length && (!user.kycStatus || user.kycStatus === "not_submitted"),
  pending_kyc: user => user.kycStatus === "pending" || user.kycStatus === "submitted",
  suspended: user => user.isSuspended === true,
};

function legacyDirectory(rows: Account[], search: string, filter: Filter, sort: Sort, page: number): Directory {
  const term = search.toLowerCase();
  const digits = term.replace(/[\s()+-]/g, "").replace(/^91(?=\d{10}$)/, "");
  const matches = rows.filter(user => matchesFilter[filter](user) &&
    (!term || [user.name, user.email, user.mobile].some(value => value?.toLowerCase().includes(term)) ||
      (/^\d+$/.test(digits) && user.mobile?.includes(digits))));
  matches.sort((a,b) => sort === "az" ? (a.name ?? "").localeCompare(b.name ?? "", "en", { sensitivity: "base" }) :
    ((a.createdAt ?? "").localeCompare(b.createdAt ?? "") || a._id.localeCompare(b._id)) * (sort === "old" ? 1 : -1));
  const current = Math.min(page, Math.max(1, Math.ceil(matches.length / PAGE_SIZE)));
  const counts = Object.fromEntries(filters.map(([filterKey, , countKey]) =>
    [countKey, rows.filter(matchesFilter[filterKey]).length])) as Directory["counts"];
  return { items: matches.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE), total: matches.length, page: current, counts };
}

export function useUsers(search: string, filter: Filter, sort: Sort, page: number) {
  const [directory, setDirectory] = useState<Directory>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [completed, setCompleted] = useState<number>();
  const reload = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError("");
    async function load() {
      const response = await api.get<Directory | Account[]>("/admin/users", {
        signal, params: { search, filter, sort, page, limit: PAGE_SIZE },
      });
      if (!Array.isArray(response.data)) return response.data;
      // Older deployments return cursor pages. Read all pages before deriving directory totals.
      const rows = new Map(response.data.map(user => [user._id, user]));
      let cursor = response.headers["x-next-cursor"];
      while (cursor && !signal.aborted) {
        const next = await api.get<Account[]>("/admin/users", { signal, params: { cursor, limit: 100 } });
        next.data.forEach(user => rows.set(user._id, user));
        cursor = next.headers["x-next-cursor"];
      }
      return legacyDirectory([...rows.values()], search, filter, sort, page);
    }
    load().then(value => {
      if (!signal.aborted) { setDirectory(value); setCompleted(revision); }
    }).catch(cause => {
      if (!signal.aborted) setError(errorMessage(cause, "Could not load user accounts."));
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [search, filter, sort, page, revision]);

  async function decide(user: Account, action: Decision, remarks: string): Promise<Account> {
    const url = `/admin/users/${user._id}`;
    let updated: Account;
    if (action === "suspend" || action === "restore") {
      const isSuspended = action === "suspend";
      await api.put(url + "/suspend", { isSuspended });
      updated = { ...user, isSuspended };
    } else {
      if (!user.kycDocuments?.length) throw new Error("Documents are required.");
      const notes = remarks.trim();
      if (action !== "approve" && notes.length < 10) throw new Error("Enter at least 10 characters.");
      const isVerifiedIdentity = action === "approve";
      const reviewNotes = notes.length >= 10 ? notes : "Identity approved by administrator.";
      await api.put(url + "/identity", { approved: isVerifiedIdentity, correctionRequired: action === "correction", notes: reviewNotes });
      updated = { ...user, isVerifiedIdentity, kycStatus: isVerifiedIdentity ? "approved" :
        action === "correction" ? "correction_required" : "rejected", identityReview: { notes: reviewNotes } };
    }
    setDirectory(current => current && { ...current, items: current.items.map(row => row._id === user._id ? updated : row) });
    reload();
    return updated;
  }

  return { directory, loading, error, completed, revision, reload, decide };
}

