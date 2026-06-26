import { useEffect, useState } from "react";
import { getDepositante } from "./config";
import { getStoredUser, type ColetorUser } from "./auth";

export function useDepositante() {
  const [dep, setDep] = useState<{ id: number; nome: string } | null>(null);
  useEffect(() => {
    getDepositante().then(setDep);
  }, []);
  return dep;
}

export function useUser() {
  const [user, setUser] = useState<ColetorUser | null>(null);
  useEffect(() => {
    getStoredUser().then(setUser);
  }, []);
  return user;
}

const SUPERVISOR_ROLES = ["admin", "supervisor"];
export function isSupervisor(role?: string) {
  return !!role && SUPERVISOR_ROLES.includes(role.toLowerCase());
}
