import QRCode from "qrcode";

export default async function QrTokenPass({ tokenNo, orderId }: { tokenNo: string; orderId: number }) {
  const payload = `CANTEEN-TOKEN:${tokenNo}:ORDER:${orderId}`;
  const svg = await QRCode.toString(payload, {
    type: "svg",
    margin: 1,
    width: 112,
    color: { dark: "#1e1b18", light: "#ffffff" },
  });

  return (
    <div className="inline-flex flex-col items-center rounded-[14px] border border-line bg-white p-2.5 shadow-sm">
      <div
        className="size-[112px]"
        aria-label={`QR code for token ${tokenNo}`}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <span className="mt-1.5 text-[10px] font-semibold tracking-wide text-muted">SCAN AT COUNTER</span>
    </div>
  );
}
