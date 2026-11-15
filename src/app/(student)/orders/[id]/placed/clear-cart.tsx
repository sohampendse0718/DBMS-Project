"use client";

import { useEffect } from "react";
import { useCart } from "@/components/cart";

/** The order is saved in the database now, so the session cart is emptied. */
export default function ClearCart() {
  const { clear, ready } = useCart();
  useEffect(() => {
    if (ready) clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  return null;
}
