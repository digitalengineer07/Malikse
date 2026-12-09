import { useCallback, useEffect, useState } from "react";
import { isAxiosError } from "axios";
import api from "../services/authService";
import { adminService, type StaffAccount } from "../services/adminService";

export type Role = "ADVISOR" | "VERIFIER";
export type Member = {
  id: string;
  name: string;
  role: Role;
  phone: string;
  email?: string;
  active: boolean;
  activeAssignments?: number;
  reviewsCompleted?: number;
};
export type NewMember = Pick<Member, "name" | "role" | "phone" | "email"> & { password: string };

export function errorMessage(error: unknown, fallback: string) {
  if (!isAxiosError(error)) return fallback;
  if (error.response?.status === 404 && error.response.data?.message === "Endpoint not found" &&
      error.config?.url?.endsWith("/reset-password")) {
    return "Staff password reset requires a server update.";
  }
  return typeof error.response?.data?.message === "string" ? error.response.data.message : fallback;
}

function toMember(account: StaffAccount): Member {
  return {
    id: account.id,
    name: account.name,
    role: account.role === "verifier" ? "VERIFIER" : "ADVISOR",
    phone: account.mobile,
    email: account.email,
    active: account.isActive !== false,
    activeAssignments: account.assignments,
    reviewsCompleted: account.reviewsDone,
  };
}

// Older servers return the workload only through the member's paginated history.
async function loadCounts(id: string, signal: AbortSignal) {
  type Workload = {
    assigned: { status: string }[];
    history: unknown[];
    nextAssigned?: string;
    nextHistory?: string;
  };
  let assignedCursor: string | undefined;
  let historyCursor: string | undefined;
  let activeAssignments = 0;
  let reviewsCompleted = 0;
  do {
    const { data }: { data: Workload } = await api.get(`/admin/staff/${id}/workload`, {
      signal, params: { assignedCursor, historyCursor, limit: 100 },
    });
    // The API returns page one for either cursor when omitted.
    const first = !assignedCursor && !historyCursor;
    if (first || assignedCursor) {
      activeAssignments += data.assigned.filter(row => row.status === "pending" || row.status === "advisor_verified").length;
      assignedCursor = data.nextAssigned;
    }
    if (first || historyCursor) {
      reviewsCompleted += data.history.length;
      historyCursor = data.nextHistory;
    }
  } while (assignedCursor || historyCursor);
  return { activeAssignments, reviewsCompleted };
}

export function useStaff() {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function load() {
      setError("");
      setLoading(true);
      try {
        const rows = new Map<string, Member>();
        let cursor: string | undefined;
        do {
          const page = await adminService.listStaff(cursor, signal);
          page.forEach(account => rows.set(account.id, toMember(account)));
          cursor = page.nextCursor;
        } while (cursor);
        if (signal.aborted) return;
        const directory = Array.from(rows.values());
        setMembers(directory);
        setReady(true);
        const missing = directory.filter(row => row.activeAssignments == null || row.reviewsCompleted == null);
        for (let start = 0; start < missing.length && !signal.aborted; start += 4) {
          const batch = missing.slice(start, start + 4);
          const results = await Promise.allSettled(batch.map(row => loadCounts(row.id, signal)));
          if (signal.aborted) return;
          const counts = new Map<string, Awaited<ReturnType<typeof loadCounts>>>();
          results.forEach((result, index) => {
            if (result.status === "fulfilled") counts.set(batch[index].id, result.value);
          });
          setMembers(current => current.map(row => counts.has(row.id) ? { ...row, ...counts.get(row.id) } : row));
        }
      } catch (cause) {
        if (!signal.aborted) setError(errorMessage(cause, "Could not load the staff directory."));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [revision]);

  async function create(input: NewMember) {
    const account = await adminService.createStaff({
      role: input.role === "VERIFIER" ? "verifier" : "advisor",
      name: input.name, mobile: input.phone, email: input.email, password: input.password,
    });
    const member = toMember(account);
    setMembers(previous => [member, ...previous.filter(row => row.id !== member.id)]);
    refresh();
  }
  async function setActive(member: Member) {
    await adminService.toggleStaffStatus(member.id, !member.active);
    setMembers(previous => previous.map(row => row.id === member.id ? { ...row, active: !member.active } : row));
    refresh();
  }
  async function reset(member: Member, password: string) {
    await api.post(`/admin/staff/${member.id}/reset-password`, { password });
  }
  const openAssignments = members.every(row => row.activeAssignments != null)
    ? members.reduce((sum, row) => sum + (row.activeAssignments ?? 0), 0) : undefined;
  return { members, loading, ready, error, refresh, openAssignments, create, setActive, reset };
}
