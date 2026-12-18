/** /owner: console of the stage household. Signing in needs the admin code; nothing here is reachable by a caller. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { HouseholdPublic, InviteResponse, OwnerLoginResponse, OwnerView, RoleTokenResponse } from "../../../shared/protocol";
import { ApiError, api } from "../lib/api";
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
  const loading = useRef(false);

  /** back to the admin-code form. Only for a token the server itself refused. */
  const signOut = useCallback(() => {
    setToken(null);
    setLinks(null);
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      /* private mode */
    }
  }, []);

  const loadLinks = useCallback(
    async (t: string) => {
      if (loading.current) return;
      loading.current = true;
      try {
        const [hh, stage, oma] = await Promise.all([
          api<{ household: HouseholdPublic }>("GET", "/api/owner/household", undefined, t),
          api<RoleTokenResponse>("POST", "/api/owner/token", { role: "stage" }, t),
          api<RoleTokenResponse>("POST", "/api/owner/token", { role: "oma" }, t),
        ]);
        setHousehold(hh.household);
        setLinks({ callUrl: `${window.location.origin}/call/${hh.household.line}`, stageUrl: stage.url, omaUrl: oma.url });
      } catch (e) {
        // "unauthorized" from the server: the token expired, or the server restarted with another secret.
        // Anything else (no network, a busy server) says nothing about the token: keep it.
        if (e instanceof ApiError && e.code === "unauthorized") signOut();
      } finally {
        loading.current = false;
      }
    },
    [signOut],
  );

  // load the links after signing in; while that fails for lack of a connection, try again every few seconds
  useEffect(() => {
    if (!token || links) return;
    void loadLinks(token);
    const again = setInterval(() => void loadLinks(token), 4000);
    return () => clearInterval(again);
  }, [token, links, loadLinks]);

  // "denied" means the socket did not open several times in a row. A hall Wi-Fi that drops for a few seconds
  // does that too, so ask the server: only its "unauthorized" signs this console out.
  useEffect(() => {
    if (!denied || !token) return;
    let live = true;
    const ask = () =>
      void api("GET", "/api/owner/household", undefined, token).catch((e) => {
        if (live && e instanceof ApiError && e.code === "unauthorized") signOut();
      });
    ask();
    const again = setInterval(ask, 5000);
    return () => {
      live = false;
      clearInterval(again);
    };
  }, [denied, token, signOut]);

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
