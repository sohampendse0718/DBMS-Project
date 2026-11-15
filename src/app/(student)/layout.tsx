import { requireUser } from "@/lib/auth";
import { CartProvider } from "@/components/cart";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser("STUDENT");
  return (
    <CartProvider userId={me.user_id}>
      <div className="relative mx-auto min-h-screen max-w-[430px] bg-bg">{children}</div>
    </CartProvider>
  );
}
