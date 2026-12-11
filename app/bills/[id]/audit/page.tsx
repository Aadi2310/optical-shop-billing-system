"use client";

import { useParams } from "next/navigation";
import { AuditView } from "@/components/audit/audit-view";

export default function BillAuditPage() {
  const { id } = useParams<{ id: string }>();
  return <AuditView billId={id} />;
}
