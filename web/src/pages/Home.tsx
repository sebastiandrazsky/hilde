/** /: what a judge sees first. One button starts a private practice household. */
import { useEffect, useState } from "react";
import type { HealthResponse } from "../../../shared/protocol";
import { api } from "../lib/api";
import HomeScreen from "../screens/Home";

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    api<HealthResponse>("GET", "/api/health")
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);
  return (
    <HomeScreen
      health={health}
      creating={creating}
      actions={{
        createSandbox: () => {
          setCreating(true);
          // the practice page creates the household itself; a fresh one every time this button is used
          try {
            sessionStorage.removeItem("hilde.sandbox");
          } catch {
            /* private mode */
          }
          window.location.assign("/sandbox");
        },
      }}
    />
  );
}
