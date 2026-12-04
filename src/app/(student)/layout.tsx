import { requireUser } from "@/lib/auth";
import { CartProvider } from "@/components/cart";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser("STUDENT");
  return (
    <CartProvider userId={me.user_id}>
      <div className="min-h-screen md:bg-[#efe8de] md:py-5">
        <div className="relative mx-auto min-h-screen max-w-[430px] bg-bg md:min-h-[calc(100vh-40px)] md:rounded-[28px] md:border md:border-line md:shadow-[0_20px_50px_rgba(30,27,24,0.1)]">
          {children}
        </div>
      </div>
    </CartProvider>
  );
}
