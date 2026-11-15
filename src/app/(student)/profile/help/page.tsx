import { MobileHeader } from "@/components/shells";

const FAQ = [
  ["How do I collect my order?", "Wait until your order shows Ready for Pickup, then show your token at the counter and pay by cash or UPI."],
  ["Can I cancel an order?", "Yes, but only while it is still Pending. Once the kitchen starts preparing it, it can no longer be cancelled."],
  ["Why can't I add an item?", "Items marked Out of Stock cannot be ordered. You can order up to 10 of each item."],
  ["I forgot my password", "Ask the canteen admin at the counter to reset it for you."],
];

export default function HelpPage() {
  return (
    <div className="pb-10">
      <MobileHeader title="Help & Support" back="/profile" />
      <ul className="flex flex-col gap-3 px-5">
        {FAQ.map(([q, a]) => (
          <li key={q} className="card p-4">
            <p className="text-[14px] font-semibold">{q}</p>
            <p className="mt-1 text-[13px] text-muted">{a}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
