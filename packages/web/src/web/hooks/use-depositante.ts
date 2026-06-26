/**
 * use-depositante — store global simples
 * 
 * O nome é gravado junto com o ID no momento da seleção (via layout.tsx).
 * Todas as telas leem desse store e atualizam imediatamente — sem fetch, sem cache.
 */
import { useState, useEffect } from "react";

const ID_KEY   = "nt_tef_depositante";
const NOME_KEY = "nt_tef_depositante_nome";
const CHANGE_EVENT = "nt_tef_depositante_change";

export function getCurrentId(): number {
  return Number(localStorage.getItem(ID_KEY) ?? 0);
}

export function getCurrentNome(): string {
  return localStorage.getItem(NOME_KEY) ?? "";
}

export function useDepositante() {
  const [depositanteId,   setDepositanteId]   = useState<number>(getCurrentId);
  const [depositanteNome, setDepositanteNome] = useState<string>(getCurrentNome);

  useEffect(() => {
    const sync = () => {
      setDepositanteId(getCurrentId());
      setDepositanteNome(getCurrentNome());
    };
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  /** Chame select(id, nome) no ponto de seleção (layout.tsx) */
  const select = (id: number, nome: string = "") => {
    localStorage.setItem(ID_KEY,   String(id));
    localStorage.setItem(NOME_KEY, nome);
    setDepositanteId(id);
    setDepositanteNome(nome);
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  };

  return { depositanteId, depositanteNome, select };
}
