import { useEffect, useState } from "react";

export function useAccountRevision() {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener("shopverse:account-updated", refresh);
    return () => window.removeEventListener("shopverse:account-updated", refresh);
  }, []);
  return revision;
}
