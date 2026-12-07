import { useCallback, useEffect, useRef, useState } from "react";
import type { PropertyRow } from "../../components/staff/PropertyActivity";
import type { StaffAccount } from "../services/adminService";
import api from "../services/authService";
import { workflowService, type Listing } from "../services/workflowService";
import { errorMessage } from "./useStaff";

export type Profile = StaffAccount & { advisorCode?: string; assignedDistricts?: string[] };
type Workload = {
  assigned: PropertyRow[];
  history: PropertyRow[];
  nextAssigned?: string;
  nextHistory?: string;
};

export function useStaffActivity(id: string) {
  const [member, setMember] = useState<Profile>();
  const [workload, setWorkload] = useState<Workload>();
  const [attempt, setAttempt] = useState(0);
  const [profileError, setProfileError] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const url = "/admin/staff/" + encodeURIComponent(id);

  const details = useRef(new Map<string, Promise<Listing>>());
  const requests = useRef(new Set<AbortController>());
  useEffect(() => {
    const pending = requests.current;
    const cached = details.current;
    return () => {
      pending.forEach(controller => controller.abort());
      pending.clear();
      cached.clear();
    };
  }, [id]);

  const loadProperty = useCallback((propertyId: string) => {
    const cached = details.current.get(propertyId);
    if (cached) return cached;
    const controller = new AbortController();
    requests.current.add(controller);
    const request = workflowService.detail(propertyId, false, controller.signal)
      .catch(error => {
        if (details.current.get(propertyId) === request) details.current.delete(propertyId);
        throw error;
      }).finally(() => requests.current.delete(controller));
    if (details.current.size >= 12) {
      const oldest = details.current.keys().next().value;
      if (oldest !== undefined) details.current.delete(oldest);
    }
    details.current.set(propertyId, request);
    return request;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    setProfileError("");
    setLoading(true);
    api.get<Profile>(url, { signal }).then(({ data }) => {
      if (!signal.aborted) setMember(data);
    }).catch(cause => {
      if (!signal.aborted) setProfileError(errorMessage(cause, "Could not load the staff profile."));
    });

    async function loadWorkload() {
      const assigned = new Map<string, PropertyRow>();
      const history = new Map<string, PropertyRow>();
      let assignedCursor: string | undefined;
      let historyCursor: string | undefined;
      do {
        const response = await api.get<Workload>(url + "/workload", {
          signal, params: { assignedCursor, historyCursor, limit: 100 },
        });
        if (signal.aborted) return;
        const page = response.data;
        // An omitted cursor returns the first page again for that section.
        const first = !assignedCursor && !historyCursor;
        if (first || assignedCursor) {
          page.assigned.forEach(row => assigned.set(row._id, row));
          assignedCursor = page.nextAssigned;
        }
        if (first || historyCursor) {
          page.history.forEach(row => history.set(row._id, row));
          historyCursor = page.nextHistory;
        }
        setWorkload({ assigned: [...assigned.values()], history: [...history.values()] });
      } while (assignedCursor || historyCursor);
    }
    loadWorkload().catch(cause => {
      if (!signal.aborted) setError(errorMessage(cause, "Could not load staff activity."));
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [url, attempt]);

  return { member, workload, profileError, error, loading, loadProperty, retry: () => setAttempt(value => value + 1) };
}
