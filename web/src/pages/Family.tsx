/** /family#invite=<code>: a relative's phone. The invite registers this device once; afterwards /family is enough. */
import { useState } from "react";
import { takeHashParam } from "../lib/api";
import { LiveFamily } from "../live/LiveFamily";

export default function FamilyPage() {
  const [invite] = useState(() => takeHashParam("invite"));
  return <LiveFamily scope={null} invite={invite} />;
}
