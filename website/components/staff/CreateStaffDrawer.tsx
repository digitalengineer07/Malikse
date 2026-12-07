import React, { useLayoutEffect, useRef, useState } from "react";
import { errorMessage, type Member, type NewMember, type Role } from "../../src/hooks/useStaff";
import { StaffIcon } from "./StaffIcon";

export type StaffAction = { kind: "create" } | { kind: "reset" | "status"; member: Member };

export function CreateStaffDrawer({ action, close, create, reset, setActive, onSuccess }: {
  action: StaffAction; close: () => void; create: (input: NewMember) => Promise<void>;
  reset: (member: Member, password: string) => Promise<void>; setActive: (member: Member) => Promise<void>;
  onSuccess: (message: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [role, setRole] = useState<Role>("ADVISOR");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    const pane = dialog.current!;
    const trigger = document.activeElement;
    pane.showModal();
    (pane.querySelector("input") ?? pane.querySelector("button"))?.focus();
    return () => {
      pane.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  const creating = action.kind === "create";
  const statusText = action.kind === "status" && !action.member.active ? "Reactivate" : "Deactivate";
  const title = creating ? "New staff account" : action.kind === "reset" ? "Reset password" : statusText + " staff account";
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") ?? "");
    setError("");
    setBusy(true);
    try {
      let message: string;
      if (action.kind === "create") {
        const name = String(data.get("staffName")).trim();
        if (!name) { setError("Enter the staff member’s name."); return; }
        const email = String(data.get("staffEmail")).trim();
        await create({ name, phone: String(data.get("phone")), role, email: email || undefined, password });
        message = name + " can now sign in with the temporary password.";
      } else if (action.kind === "reset") {
        await reset(action.member, password);
        message = "Password updated for " + action.member.name + ".";
      } else {
        await setActive(action.member);
        message = action.member.name + (action.member.active ? " was deactivated." : " was reactivated.");
      }
      onSuccess(message);
    } catch (cause) {
      setError(errorMessage(cause, "Could not save your changes. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="dr" role="dialog" aria-modal="true" aria-labelledby="staff-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}
    onClick={event => {
      if (busy || event.target !== dialog.current) return;
      const bounds = dialog.current!.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX >= bounds.right ||
          event.clientY < bounds.top || event.clientY >= bounds.bottom) close();
    }}>
    <header className="dh"><button type="button" className="x" onClick={close} disabled={busy} aria-label="Close">
      <StaffIcon name="close" /></button><h3 className="disp" id="staff-dialog-title">{title}</h3>
      <p>{creating ? "They can sign in right away with the temporary password." :
        action.kind === "reset" ? "Set a new temporary password for " + action.member.name + "." :
          action.member.name + (action.member.active ? " will lose staff access." : " will regain staff access.")}</p>
    </header>
    <form className="db" autoComplete="off" onSubmit={submit}><fieldset disabled={busy}>
      {creating && <>
        <div className="rseg" role="group" aria-label="Staff role">{(["ADVISOR","VERIFIER"] as const).map(value =>
          <button type="button" key={value} aria-pressed={value === role} onClick={() => setRole(value)}>
            {value === "ADVISOR" ? "Advisor" : "Verifier"}</button>)}</div>
        <label className="field"><span>Full name</span><span className="box"><StaffIcon name="person" />
          <input name="staffName" required minLength={2} maxLength={200} placeholder="Staff member’s name" autoComplete="off" /></span></label>
        <label className="field"><span>Mobile number</span><span className="box"><span className="cc">+91</span>
          <input name="phone" required type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}"
            title="Enter exactly 10 digits" placeholder="10-digit number" autoComplete="off" /></span></label>
        <label className="field"><span>Email <em>(optional)</em></span><span className="box"><StaffIcon name="mail" />
          <input name="staffEmail" type="email" maxLength={254} placeholder="name@malikse.com" autoComplete="off" /></span></label>
      </>}
      {action.kind !== "status" && <div className="field"><label htmlFor="staff-temp-password">Temporary password</label>
        <div className="box"><StaffIcon name="lock" />
          <input id="staff-temp-password" name="password" type={visible ? "text" : "password"} required minLength={8}
            autoComplete="new-password" placeholder="At least 8 characters" />
          <button type="button" className="eye" aria-label={visible ? "Hide password" : "Show password"}
            aria-pressed={visible} onClick={() => setVisible(!visible)}><StaffIcon name="eye" /></button></div></div>}
      <button className="cbtn btn-sun" type="submit">{busy ? "Saving…" : creating ? "Create " + role.toLowerCase() :
        action.kind === "reset" ? "Reset password" : statusText + " account"}</button>
      {error && <div className="msg err" role="alert">{error}</div>}
    </fieldset></form>
  </dialog>;
}
