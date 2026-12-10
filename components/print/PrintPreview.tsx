"use client";

import { useEffect, useRef, useState } from "react";
import type { BillDTO } from "@/lib/bill-service";
import { PrintBill } from "@/components/print/PrintBill";

const SHEET_WIDTH_PX = 210 / 25.4 * 96;
const SHEET_HEIGHT_PX = 297 / 25.4 * 96;

export function PrintPreview({ bill }: { bill: BillDTO }) {
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.55);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setScale(Math.min(1, entry.contentRect.width / SHEET_WIDTH_PX)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div ref={frame} className="print-preview-frame" style={{ height: `${SHEET_HEIGHT_PX * scale}px` }}><PrintBill bill={bill} scale={scale} /></div>;
}
