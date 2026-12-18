/** /owner: console of the stage household. Signing in needs the admin code; nothing here is reachable by a caller. */
import { useCallback, useEffect, useState } from "react";
import type { HouseholdPublic, InviteResponse, OwnerLoginResponse, OwnerView, RoleTokenResponse } from "../../../shared/protocol";
import { api } from "../lib/api";
import { useLiveView } from "../lib/socket";
import OwnerScreen from "../screens/Owner";
import type { OwnerScreenProps } from "../screens/contracts";

const KEY = "hilde.owner.token";

export default function OwnerPage() {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(KEY);
    } catch {
      return null;
    }
  });
  const [error, setError] = useState<string | undefined>();
  const [household, setHousehold] = useState<HouseholdPublic | null>(null);
  const [invites, setInvites] = useState<OwnerScreenProps["invites"]>({});
  const [links, setLinks] = useState<OwnerScreenProps["links"]>(null);
  const { view, socket, denied } = useLiveView<OwnerView>(token, "owner");

  const loadLinks = useCallback(async (t: string) => {
    try {
      const [hh, stage, oma] = await Promise.all([
        api<{ household: HouseholdPublic }>("GET", "/api/owner/household", undefined, t),
        api<RoleTokenResponse>("POST", "/api/owner/token", { role: "stage" }, t),
        api<RoleTokenResponse>("POST", "/api/owner/token", { role: "oma" }, t),
      ]);
      setHousehold(hh.household);
      setLinks({ callUrl: `${window.location.origin}/call/${hh.household.line}`, stageUrl: stage.url, omaUrl: oma.url });
    } catch {
      // the token expired or the server restarted with another secret
      setToken(null);
      try {
        sessionStorage.removeItem(KEY);
      } catch {
        /* private mode */
      }
    }
  }, []);

  useEffect(() => {
    if (token) void loadLinks(token);
  }, [token, loadLinks]);
  useEffect(() => {
    if (denied) setToken(null);
  }, [denied]);

  return (
    <OwnerScreen
      loggedIn={!!token}
      error={error}
      household={view?.household ?? household}
      invites={invites}
      links={links}
      actions={{
        login: (adminCode) => {
          setError(undefined);
          api<OwnerLoginResponse>("POST", "/api/owner/login", { adminCode })
            .then((r) => {
              try {
                sessionStorage.setItem(KEY, r.ownerToken);
              } catch {
                /* private mode */
              }
              setHousehold(r.household);
              setToken(r.ownerToken);
            })
            .catch((e) => setError(e instanceof Error ? e.message : "Sign-in failed."));
        },
        invite: (memberId) => {
          if (!token) return;
          api<InviteResponse>("POST", "/api/owner/invite", { memberId }, token)
            .then((r) => setInvites((prev) => ({ ...prev, [memberId]: { url: r.url, expiresAt: r.expiresAt } })))
            .catch((e) => setError(e instanceof Error ? e.message : "The invite could not be created."));
        },
        reset: () => socket.current?.send({ type: "owner.reset" }),
      }}
    />
  );
}
