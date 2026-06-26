import { useEffect, useRef, useCallback } from "react";
import { Platform } from "react-native";

// ─── Hook do scanner físico (wedge / teclado) ─────────────────────────────────
// Leitores laser industriais emulam um teclado: enviam os dígitos rapidamente
// seguidos de Enter. Este hook captura essa entrada via um TextInput sempre
// focado e invisível, detectando a leitura quando o Enter chega ou quando há
// uma pausa curta entre teclas (modo burst).
//
// Uso:
//   const { inputProps, ref } = useWedgeScanner(onScan);
//   <TextInput {...inputProps} ref={ref} style={{ height: 0, width: 0, opacity: 0 }} />
//
// O TextInput deve permanecer montado e focado. Em telas com câmera, o wedge
// continua funcionando em paralelo.

export function useWedgeScanner(onScan: (code: string) => void, enabled = true) {
  const bufferRef = useRef<string>("");
  const timerRef = useRef<any>(null);
  const inputRef = useRef<any>(null);

  const flush = useCallback(() => {
    const code = bufferRef.current.trim();
    bufferRef.current = "";
    if (code.length >= 3) onScan(code);
  }, [onScan]);

  // Re-foca o input invisível para manter o wedge ativo
  const refocus = useCallback(() => {
    if (!enabled) return;
    if (Platform.OS === "web") return;
    setTimeout(() => inputRef.current?.focus?.(), 50);
  }, [enabled]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const onChangeText = useCallback(
    (text: string) => {
      bufferRef.current = text;
      if (timerRef.current) clearTimeout(timerRef.current);
      // burst detection: leitores enviam tudo em <100ms
      timerRef.current = setTimeout(() => {
        flush();
        inputRef.current?.clear?.();
      }, 120);
    },
    [flush]
  );

  const onSubmitEditing = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    flush();
    inputRef.current?.clear?.();
    refocus();
  }, [flush, refocus]);

  return {
    ref: inputRef,
    refocus,
    inputProps: {
      onChangeText,
      onSubmitEditing,
      blurOnSubmit: false,
      autoFocus: enabled,
      showSoftInputOnFocus: false, // não abre teclado virtual
      caretHidden: true,
      autoCorrect: false,
      autoCapitalize: "none" as const,
    },
  };
}
