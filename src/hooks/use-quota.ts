import { useEffect, useSyncExternalStore } from "react";
import {
  getQuotaSnapshot,
  initializeQuotaStore,
  subscribeQuota,
} from "#/services/quota-service";

export function useQuota() {
  const quota = useSyncExternalStore(
    subscribeQuota,
    getQuotaSnapshot,
    getQuotaSnapshot,
  );

  useEffect(() => {
    void initializeQuotaStore();
  }, []);

  return quota;
}
