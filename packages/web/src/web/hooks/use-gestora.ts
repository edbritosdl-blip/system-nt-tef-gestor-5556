import { useState, useEffect } from "react";

const STORAGE_KEY = "nt_tef_gestora_id";
const CHANGE_EVENT = "nt_tef_gestora_change";

function getCurrentId(): number | null {
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored ? Number(stored) : null;
}

export function useGestora() {
  const [gestoraId, setGestoraId] = useState<number | null>(getCurrentId);

  // Sincroniza com mudanças feitas em qualquer outra instância do hook
  useEffect(() => {
    const handleCustom = () => {
      setGestoraId(getCurrentId());
    };
    window.addEventListener(CHANGE_EVENT, handleCustom);
    window.addEventListener("storage", handleCustom);
    return () => {
      window.removeEventListener(CHANGE_EVENT, handleCustom);
      window.removeEventListener("storage", handleCustom);
    };
  }, []);

  const select = (id: number) => {
    setGestoraId(id);
    localStorage.setItem(STORAGE_KEY, String(id));
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  };

  const clear = () => {
    setGestoraId(null);
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  };

  return { gestoraId, select, clear };
}
