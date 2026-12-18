import { useState } from "react";
import type { HouseholdPublic } from "../../../shared/protocol";
import PreviewChrome, { previewParams } from "../design/PreviewChrome";
import Owner from "../screens/Owner";
import type { OwnerScreenProps } from "../screens/contracts";

/**
 * /preview/owner?state=login|login_error|loading|console|console_invite|console_expired|console_no_links
 * SIMULATED: the household, the invite and the links are typed in by hand. Buttons change local state only.
 */
const ORIGIN = typeof window !== "undefined" ? window.location.origin : "https://hilde.example";

const household: HouseholdPublic = {
  id: "hh_stage",
  kind: "stage",
  protectedName: "Oma Erika",
  line: "4471",
  members: [
    { id: "sebastian", name: "Sebastian", relation: "grandson", enrolled: true, online: true, simulated: false },
    { id: "maria", name: "Maria", relation: "daughter", enrolled: false, online: false, simulated: false },
  ],
};

const links = {
  callUrl: `${ORIGIN}/call/4471`,
  stageUrl: `${ORIGIN}/stage?token=SIMULATED-stage-token`,
  omaUrl: `${ORIGIN}/oma?token=SIMULATED-oma-token`,
};

const STATES = ["login", "login_error", "loading", "console", "console_invite", "console_expired", "console_no_links"] as const;
type Name = (typeof STATES)[number];

export default function OwnerPreview() {
  const wanted = previewParams().get("state") as Name | null;
  const name: Name = wanted && STATES.includes(wanted) ? wanted : "login";
  const [invites, setInvites] = useState<OwnerScreenProps["invites"]>((): OwnerScreenProps["invites"] => {
    const url = `${ORIGIN}/family?invite=SIMULATED-one-time-invite`;
    if (name === "console_invite") return { maria: { url, expiresAt: Date.now() + 9 * 60_000 + 41_000 } };
    if (name === "console_expired") return { maria: { url, expiresAt: Date.now() - 60_000 } };
    return {};
  });
  const [note, setNote] = useState<string | undefined>(undefined);

  const props: OwnerScreenProps = {
    loggedIn: name !== "login" && name !== "login_error",
    error: name === "login_error" ? "That code is not right. Check it and try again." : note,
    household: name === "loading" ? null : household,
    invites,
    links: name === "console_no_links" || name === "loading" ? null : links,
    actions: {
      login: () => setNote("SIMULATED preview: nothing was sent."),
      invite: (memberId) =>
        setInvites((cur) => ({
          ...cur,
          [memberId]: { url: `${ORIGIN}/family?invite=SIMULATED-invite-${memberId}`, expiresAt: Date.now() + 10 * 60_000 },
        })),
      reset: () => setInvites({}),
    },
  };

  return (
    <>
      <Owner {...props} />
      <PreviewChrome title="Owner" states={STATES} current={name} />
    </>
  );
}
