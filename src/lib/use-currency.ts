"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/components/AppShell";
import {
  CURRENCY_EVENT,
  CURRENCY_STORAGE_KEY,
  DEFAULT_CURRENCY,
  getStoredCurrency,
  normalizeCurrency,
  setStoredCurrency,
  type CurrencyCode,
} from "@/lib/currency";

/**
 * Retourne la devise d'affichage active de l'utilisateur (FCFA par défaut),
 * synchronisée avec le profil connecté et les changements immédiats dans Paramètre.
 */
export function useCurrency(): CurrencyCode {
  const { me } = useSession();
  const [currency, setCurrency] = useState<CurrencyCode>(() =>
    me?.user?.currency ? normalizeCurrency(me.user.currency) : DEFAULT_CURRENCY
  );

  useEffect(() => {
    if (me?.user?.currency) {
      const next = normalizeCurrency(me.user.currency);
      setCurrency(next);
      setStoredCurrency(next);
    } else if (!me) {
      setCurrency(getStoredCurrency() || DEFAULT_CURRENCY);
    }
  }, [me]);

  useEffect(() => {
    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent<CurrencyCode>).detail;
      setCurrency(normalizeCurrency(detail ?? getStoredCurrency()));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key && e.key !== CURRENCY_STORAGE_KEY) return;
      setCurrency(getStoredCurrency());
    };
    window.addEventListener(CURRENCY_EVENT, onChanged);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CURRENCY_EVENT, onChanged);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return currency;
}
