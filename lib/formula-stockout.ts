import type { UsageFormula } from "./service-usage";

export type OrderServiceLineInput = {
  serviceId: string | null;
  serviceName: string;
  quantity: number;
};

export type FormulaAggregatedLine = {
  itemId: string;
  recommendedQty: number;
  unit: string;
  breakdown: Array<{ serviceName: string; count: number; qtyPerUnit: number }>;
};

export function selectActiveFormulasForService(
  formulas: readonly UsageFormula[],
  serviceId: string,
  onDate: string
): UsageFormula[] {
  const byItem = new Map<string, UsageFormula>();
  for (const f of formulas) {
    if (
      f.serviceId !== serviceId ||
      !f.approved ||
      f.effectiveFrom > onDate ||
      !(Number(f.qtyBase) > 0) ||
      !String(f.itemId || "").trim()
    ) {
      continue;
    }
    const existing = byItem.get(f.itemId);
    if (
      !existing ||
      f.version > existing.version ||
      (f.version === existing.version && f.effectiveFrom > existing.effectiveFrom)
    ) {
      byItem.set(f.itemId, f);
    }
  }
  return Array.from(byItem.values());
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function aggregateFormulaStockOut(
  orderLines: readonly OrderServiceLineInput[],
  formulas: readonly UsageFormula[],
  onDate: string
): {
  lines: FormulaAggregatedLine[];
  matchedServiceUnits: number;
  unmatchedServiceUnits: number;
} {
  const byItem = new Map<
    string,
    {
      itemId: string;
      recommendedQty: number;
      unit: string;
      svcMap: Map<string, { serviceName: string; count: number; qtyPerUnit: number }>;
    }
  >();

  let matchedServiceUnits = 0;
  let unmatchedServiceUnits = 0;

  for (const line of orderLines) {
    const qty = Math.max(0, Number(line.quantity) || 0);
    if (qty <= 0) continue;
    const svcId = String(line.serviceId ?? "").trim();
    const activeFormulas = svcId
      ? selectActiveFormulasForService(formulas, svcId, onDate)
      : [];

    if (activeFormulas.length === 0) {
      unmatchedServiceUnits += qty;
      continue;
    }

    matchedServiceUnits += qty;
    for (const f of activeFormulas) {
      const addQty = round4(qty * Number(f.qtyBase));
      const cur = byItem.get(f.itemId) ?? {
        itemId: f.itemId,
        recommendedQty: 0,
        unit: f.unit || "หน่วย",
        svcMap: new Map(),
      };
      cur.recommendedQty = round4(cur.recommendedQty + addQty);
      const svcKey = `${line.serviceName}::${f.qtyBase}`;
      const svcCur = cur.svcMap.get(svcKey) ?? {
        serviceName: line.serviceName || "บริการ",
        count: 0,
        qtyPerUnit: Number(f.qtyBase),
      };
      svcCur.count += qty;
      cur.svcMap.set(svcKey, svcCur);
      byItem.set(f.itemId, cur);
    }
  }

  const lines: FormulaAggregatedLine[] = Array.from(byItem.values())
    .map((x) => ({
      itemId: x.itemId,
      recommendedQty: x.recommendedQty,
      unit: x.unit,
      breakdown: Array.from(x.svcMap.values()),
    }))
    .sort((a, b) => b.recommendedQty - a.recommendedQty);

  return { lines, matchedServiceUnits, unmatchedServiceUnits };
}
