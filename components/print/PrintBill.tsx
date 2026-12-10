"use client";

import { useEffect, useState } from "react";
import type { BillDTO } from "@/lib/bill-service";
import { formatMoney } from "@/lib/money";

type Snapshot = {
  shop_name?: string;
  address?: string;
  mobile_numbers?: string[];
  phone?: string;
  footer_notes?: string;
  terms_text?: string;
  lens_options?: Array<{ code: string; label: string }>;
};

export function PrintBill({ bill, autoPrint = false, scale }: { bill: BillDTO; autoPrint?: boolean; scale?: number }) {
  const [fontsReady, setFontsReady] = useState(false);
  const snapshot = bill.shop_snapshot as Snapshot;
  const options = snapshot.lens_options ?? [];
  const right = bill.prescription?.right;
  const left = bill.prescription?.left;
  const longTopContent = bill.customer.name.length > 40 || (bill.frame_model?.length ?? 0) > 24 || (bill.lens_description?.length ?? 0) > 48;
  const longFooterContent = (snapshot.footer_notes?.length ?? 0) > 120 || (snapshot.terms_text?.length ?? 0) > 450;
  const layoutClasses = [longTopContent && "print-sheet-long-top", longFooterContent && "print-sheet-long-footer"].filter(Boolean).join(" ");

  useEffect(() => {
    let mounted = true;
    void document.fonts.ready.then(() => {
      if (!mounted) return;
      setFontsReady(true);
      if (autoPrint) window.requestAnimationFrame(() => window.print());
    });
    return () => { mounted = false; };
  }, [autoPrint]);

  return <article className={`print-sheet${bill.status === "CANCELLED" ? " print-sheet-cancelled" : ""}${layoutClasses ? ` ${layoutClasses}` : ""}`} data-print-ready={fontsReady ? "true" : undefined} style={scale ? { transform: `scale(${scale})`, transformOrigin: "top left" } : undefined}>
    <section className="prescription-copy" aria-label="Prescription copy">
      <header className="prescription-heading"><span className="prescription-number">No. <strong>{bill.bill_number}</strong></span><strong className="shop-title">{snapshot.shop_name ?? "PARIGH OPTICALS"}</strong><span className="prescription-phone">Ph. : {snapshot.phone ?? ""}</span><span className="prescription-date">Date : {formatDate(bill.order_date)}</span></header>
      <PrescriptionGrid right={right} left={left} />
      <div className="prescription-customer"><span>Name : <strong>{bill.customer.name}</strong></span><span>Model <strong>{bill.frame_model ?? ""}</strong></span></div>
      <div className="prescription-lenses"><span className="lens-caption">LENSES :</span><div className="lens-options">{options.map((option) => <span key={option.code} className={option.code === bill.lens_type?.code ? "lens-option lens-option-selected" : "lens-option"}>{option.label}</span>)}{bill.lens_description && <span className="lens-description">{bill.lens_description}</span>}</div></div>
    </section>

    <div className={`cut-line${longTopContent ? " cut-line-long-top" : ""}`} aria-hidden="true" />

    <section className="customer-copy" aria-label="Customer bill copy">
      <header className="receipt-heading">
        <div className="receipt-shop"><h1>{snapshot.shop_name ?? "PARIGH OPTICALS"}</h1><p>{snapshot.address ?? ""}</p></div>
        <div className="receipt-contacts"><p>M. : {(snapshot.mobile_numbers ?? []).join(", ")}</p><p>Ph. : {snapshot.phone ?? ""}</p></div>
        <div className="receipt-number-date"><span>No. <strong>{bill.bill_number}</strong></span><span>ORDER DATE : <strong>{formatDate(bill.order_date)}</strong></span></div>
        <div className="receipt-customer"><span>{salutation(bill.salutation)} {bill.customer.name}</span></div>
        <div className="receipt-mobile">Customer Ph. No. <strong>{bill.customer.mobile}</strong></div>
      </header>

      <div className="receipt-items" role="table" aria-label="Bill particulars and amount">
        <div className="receipt-items-heading" role="rowgroup"><div className="receipt-items-header-row" role="row"><span role="columnheader">P a r t i c u l a r s</span><span role="columnheader">Amount (Rs.)</span></div></div>
        <div className="receipt-items-body" role="rowgroup"><div className="receipt-items-content-row" role="row"><div className="receipt-item-labels" role="cell">{bill.items.map((item) => <div className="receipt-item" key={item.code}><span className="receipt-bullet" aria-hidden="true" />{item.label}{item.description ? ` ${item.description}` : ""}</div>)}</div><div className="receipt-amount-space" role="cell" /></div></div>
        <div className="receipt-total-row"><span>Total</span><strong>{formatMoney(bill.total)}</strong></div>
        <div className="receipt-total-row"><span>Advance</span><strong>{formatMoney(bill.paid)}</strong></div>
        <div className="receipt-total-row"><span>Balance</span><strong>{formatMoney(bill.balance)}</strong></div>
      </div>

      <footer className="receipt-footer">
        {(snapshot.footer_notes ?? "") && <p className="receipt-footer-note">{snapshot.footer_notes}</p>}
        {(snapshot.terms_text ?? "").split("\n").filter(Boolean).map((term, index) => <p className="receipt-term" key={`${index}-${term}`}>{/^\d+[.)]/.test(term) ? term : `${index + 1}. ${term}`}</p>)}
        <strong className="receipt-signature">For {snapshot.shop_name ?? "PARIGH OPTICALS"}</strong>
      </footer>
    </section>
    {bill.status === "CANCELLED" && <div className="cancelled-overlay" aria-label="Cancelled">CANCELLED</div>}
  </article>;
}

type PrescriptionEye = NonNullable<BillDTO["prescription"]>["right"];
function PrescriptionGrid({ right, left }: { right?: PrescriptionEye; left?: PrescriptionEye }) {
  const rows = [
    { label: "DIST.", key: "distance" as const },
    { label: "NEAR", key: "near" as const },
  ];
  return <div className="rx-grid">
    <div className="rx-eye-heading rx-empty" />
    <div className="rx-eye-heading" style={{ gridColumn: "span 3" }}>Right</div>
    <div className="rx-eye-heading" style={{ gridColumn: "span 3" }}>Left</div>
    <div className="rx-column-heading rx-empty" />
    {Array.from({ length: 2 }, (_, eye) => ["SPH", "CYL", "AXIS"].map((heading) => <div className="rx-column-heading" key={`${eye}-${heading}`}>{heading}</div>))}
    {rows.flatMap((row) => {
      const eyeValue = (eye: typeof right) => eye?.[row.key];
      const rightRow = eyeValue(right);
      const leftRow = eyeValue(left);
      return [
        <div className="rx-row-heading" key={`${row.label}-heading`}>{row.label}</div>,
        ...([rightRow, leftRow].flatMap((values, eye) => [values?.sph, values?.cyl, values?.axis].map((value, field) => <div className="rx-cell" key={`${row.label}-${eye}-${field}`}>{typeof value === "number" ? value : formatRx(value ?? null)}</div>))),
      ];
    })}
  </div>;
}

function formatRx(value: string | null) {
  if (value === null) return "";
  return value === "0.00" || value.startsWith("-") ? value : `+${value}`;
}
function formatDate(value: string) { const [year, month, day] = value.split("-"); return `${day}/${month}/${year}`; }
function salutation(value: string) { return value === "MRS" ? "Mrs." : value === "MS" ? "Ms." : value === "MASTER" ? "Master" : "Mr."; }
