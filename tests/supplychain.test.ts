import { describe, it, expect } from "vitest";
import {
  demoProducts,
  demoSuppliers,
  demoInventory,
  demoInventoryLots,
  demoQualityChecks,
  demoDemandForecasts,
  demoSupplierRiskExposures,
  demoPurchaseOrders,
  demoSupplierCorrectiveActions,
  demoMetrics,
  getFefoPickOrder,
  getLotRotationConflicts,
  getExpirySafeFefoOrder,
  getInventoryPickStatus,
  allocateFefoPicks,
  getNearExpiryDispositionQueue,
  DEMO_AS_OF_DATE,
} from "@/lib/demo-data";

describe("Supply Chain AI -- demo data integrity", () => {
  it("has at least 15 products", () => {
    expect(demoProducts.length).toBeGreaterThanOrEqual(15);
  });

  it("every product references a valid supplier", () => {
    const supplierIds = new Set(demoSuppliers.map((s) => s.id));
    for (const p of demoProducts) {
      expect(
        supplierIds.has(p.supplierId),
        `Product ${p.id} has unknown supplier ${p.supplierId}`
      ).toBe(true);
    }
  });

  it("every inventory item references a valid product", () => {
    const productIds = new Set(demoProducts.map((p) => p.id));
    for (const item of demoInventory) {
      expect(
        productIds.has(item.productId),
        `Inventory ${item.id} has unknown product ${item.productId}`
      ).toBe(true);
    }
  });

  it("every quality check references valid product and supplier", () => {
    const productIds = new Set(demoProducts.map((p) => p.id));
    const supplierIds = new Set(demoSuppliers.map((s) => s.id));
    for (const qc of demoQualityChecks) {
      expect(
        productIds.has(qc.productId),
        `QC ${qc.id} has unknown product ${qc.productId}`
      ).toBe(true);
      expect(
        supplierIds.has(qc.supplierId),
        `QC ${qc.id} has unknown supplier ${qc.supplierId}`
      ).toBe(true);
    }
  });

  it("every demand forecast references a valid product", () => {
    const productIds = new Set(demoProducts.map((p) => p.id));
    for (const f of demoDemandForecasts) {
      expect(
        productIds.has(f.productId),
        `Forecast ${f.id} has unknown product ${f.productId}`
      ).toBe(true);
    }
  });

  it("supplier performance scores are in valid range", () => {
    for (const s of demoSuppliers) {
      expect(s.performanceScore).toBeGreaterThanOrEqual(0);
      expect(s.performanceScore).toBeLessThanOrEqual(100);
      expect(s.onTimeDeliveryRate).toBeGreaterThanOrEqual(0);
      expect(s.onTimeDeliveryRate).toBeLessThanOrEqual(100);
      expect(s.qualityRating).toBeGreaterThanOrEqual(1);
      expect(s.qualityRating).toBeLessThanOrEqual(5);
    }
  });

  it("quality check defect rates are in valid range", () => {
    for (const qc of demoQualityChecks) {
      expect(qc.defectRate).toBeGreaterThanOrEqual(0);
      expect(qc.defectRate).toBeLessThanOrEqual(100);
    }
  });

  describe("supplier quality corrective actions", () => {
    it("links every action to a non-passing inspection for the same supplier", () => {
      for (const action of demoSupplierCorrectiveActions) {
        const check = demoQualityChecks.find(
          (item) => item.id === action.qualityCheckId
        );

        expect(check, `Missing quality check for ${action.id}`).toBeDefined();
        expect(check?.supplierId).toBe(action.supplierId);
        expect(check?.result).not.toBe("pass");
      }
    });

    it("keeps unresolved actions owned, time-bound, and under containment", () => {
      const unresolved = demoSupplierCorrectiveActions.filter(
        (action) => action.status !== "closed"
      );

      expect(unresolved.length).toBeGreaterThanOrEqual(2);
      for (const action of unresolved) {
        expect(action.owner).toContain(",");
        expect(new Date(action.dueDate).toString()).not.toBe("Invalid Date");
        expect(action.containmentAction.length).toBeGreaterThan(60);
        expect(action.rootCause.length).toBeGreaterThan(40);
        expect(action.effectivenessStatus).toBe("scheduled");
        expect(action.verificationEvidence).toBeNull();
      }
    });

    it("requires objective verification evidence before closure", () => {
      const closed = demoSupplierCorrectiveActions.filter(
        (action) => action.status === "closed"
      );

      expect(closed.length).toBeGreaterThanOrEqual(1);
      for (const action of closed) {
        expect(action.effectivenessStatus).toBe("effective");
        expect(action.verificationEvidence?.length ?? 0).toBeGreaterThan(60);
      }
    });

    it("defines measurable effectiveness criteria before CAPA closure", () => {
      for (const action of demoSupplierCorrectiveActions) {
        const reviewDate = new Date(action.effectivenessReviewDate);
        const dueDate = new Date(action.dueDate);

        expect(reviewDate.toString()).not.toBe("Invalid Date");
        expect(reviewDate.getTime()).toBeGreaterThan(dueDate.getTime());
        expect(action.effectivenessCriteria.length).toBeGreaterThan(75);
        expect(action.effectivenessCriteria.toLowerCase()).toMatch(
          /zero|two|three|%/
        );
      }
    });

    it("tracks typed observation units and bounded progress before closure", () => {
      const criteriaTerms = {
        steel_heats: "heats",
        first_article_inspections: "first-article inspections",
        receiving_lots: "receiving lots",
      } as const;

      expect(
        new Set(
          demoSupplierCorrectiveActions.map(
            (action) => action.effectivenessObservationUnit
          )
        ).size
      ).toBe(3);

      for (const action of demoSupplierCorrectiveActions) {
        expect(action.effectivenessObservationsRequired).toBeGreaterThan(0);
        expect(action.effectivenessObservationsCompleted).toBeGreaterThanOrEqual(0);
        expect(action.effectivenessObservationsCompleted).toBeLessThanOrEqual(
          action.effectivenessObservationsRequired
        );
        expect(action.effectivenessCriteria.toLowerCase()).toContain(
          criteriaTerms[action.effectivenessObservationUnit]
        );
        expect(action.repeatDefectsObserved).toBeGreaterThanOrEqual(0);
      }
    });

    it("only closes actions after a complete recurrence-free observation window", () => {
      for (const action of demoSupplierCorrectiveActions) {
        if (action.status === "closed") {
          expect(action.effectivenessObservationsCompleted).toBe(
            action.effectivenessObservationsRequired
          );
          expect(action.repeatDefectsObserved).toBe(0);
        } else {
          expect(action.effectivenessObservationsCompleted).toBeLessThan(
            action.effectivenessObservationsRequired
          );
        }
      }
    });

    it("renders a human-readable observation progress label for every CAPA", () => {
      for (const action of demoSupplierCorrectiveActions) {
        expect(action.observationProgressLabel).toMatch(
          /^\d+\/\d+ (steel heats|first-article inspections|receiving lots) observed, \d+ repeat defects?$/
        );
        const [completedStr, requiredStr] =
          action.observationProgressLabel.match(/^(\d+)\/(\d+)/)!.slice(1);
        expect(Number(completedStr)).toBe(
          action.effectivenessObservationsCompleted
        );
        expect(Number(requiredStr)).toBe(
          action.effectivenessObservationsRequired
        );
        expect(action.observationProgressLabel).toContain(
          String(action.repeatDefectsObserved)
        );
        expect(action.observationProgressLabel).toContain(
          action.effectivenessObservationUnit === "steel_heats"
            ? "steel heats"
            : action.effectivenessObservationUnit === "first_article_inspections"
              ? "first-article inspections"
              : "receiving lots"
        );
      }
    });

    it("links each inventory hold to the affected inspection batch", () => {
      const holdStates = new Set(
        demoSupplierCorrectiveActions.map((action) => action.inventoryHoldStatus)
      );

      expect(holdStates).toEqual(
        new Set(["hold_active", "disposition_pending", "released"])
      );
      for (const action of demoSupplierCorrectiveActions) {
        const check = demoQualityChecks.find(
          (item) => item.id === action.qualityCheckId
        );

        expect(check).toBeDefined();
        expect(action.affectedInventoryScope).toContain(check?.batchNumber);
      }
    });

    it("requires disposition evidence before held inventory is released", () => {
      const unreleased = demoSupplierCorrectiveActions.filter(
        (action) => action.inventoryHoldStatus !== "released"
      );
      const released = demoSupplierCorrectiveActions.filter(
        (action) => action.inventoryHoldStatus === "released"
      );

      expect(unreleased.length).toBeGreaterThanOrEqual(2);
      expect(released.length).toBeGreaterThanOrEqual(1);
      for (const action of unreleased) {
        expect(action.inventoryReleaseEvidence).toBeNull();
      }
      for (const action of released) {
        expect(action.inventoryReleaseEvidence?.length ?? 0).toBeGreaterThan(80);
      }
    });

    it("derives execution picking state from authoritative inventory hold status", () => {
      expect(getInventoryPickStatus("hold_active")).toBe("blocked");
      expect(getInventoryPickStatus("disposition_pending")).toBe("blocked");
      expect(getInventoryPickStatus("released")).toBe("cleared");

      for (const action of demoSupplierCorrectiveActions) {
        expect(action.inventoryPickStatus).toBe(
          getInventoryPickStatus(action.inventoryHoldStatus)
        );
      }
    });

    it("blocks WMS picking until held inventory is released", () => {
      const blocked = demoSupplierCorrectiveActions.filter(
        (action) => action.inventoryPickStatus === "blocked"
      );
      const cleared = demoSupplierCorrectiveActions.filter(
        (action) => action.inventoryPickStatus === "cleared"
      );

      expect(blocked.length).toBeGreaterThanOrEqual(2);
      expect(cleared.length).toBeGreaterThanOrEqual(1);
      for (const action of demoSupplierCorrectiveActions) {
        expect(action.inventoryHoldLocation.length).toBeGreaterThan(20);
        if (action.inventoryHoldStatus === "released") {
          expect(action.inventoryPickStatus).toBe("cleared");
        } else {
          expect(action.inventoryPickStatus).toBe("blocked");
        }
      }
    });
  });

  describe("certificate of analysis verification", () => {
    it("covers verified, mismatch, and pending certificate states", () => {
      const statuses = new Set(demoQualityChecks.map((qc) => qc.coaStatus));
      expect(statuses.has("verified")).toBe(true);
      expect(statuses.has("mismatch")).toBe(true);
      expect(statuses.has("pending")).toBe(true);
    });

    it("verified certificates carry measurable supplier claims and no discrepancy", () => {
      const verified = demoQualityChecks.filter(
        (qc) => qc.coaStatus === "verified"
      );
      expect(verified.length).toBeGreaterThanOrEqual(3);
      for (const qc of verified) {
        expect(qc.coaClaimedSpec?.length ?? 0).toBeGreaterThan(40);
        expect(qc.coaClaimedSpec).toMatch(/\d/);
        expect(qc.coaDiscrepancyNote).toBeNull();
      }
    });

    it("mismatched certificates cannot back a passing inspection", () => {
      const mismatches = demoQualityChecks.filter(
        (qc) => qc.coaStatus === "mismatch"
      );
      expect(mismatches.length).toBeGreaterThanOrEqual(1);
      for (const qc of mismatches) {
        expect(qc.result).not.toBe("pass");
        expect(qc.coaDiscrepancyNote?.length ?? 0).toBeGreaterThan(80);
        expect(qc.coaDiscrepancyNote?.toLowerCase()).toMatch(
          /measured|contradict|below|exceed/
        );
      }
    });

    it("pending certificates carry no supplier claims and stay visible", () => {
      const pending = demoQualityChecks.filter(
        (qc) => qc.coaStatus === "pending"
      );
      expect(pending.length).toBeGreaterThanOrEqual(1);
      for (const qc of pending) {
        expect(qc.coaClaimedSpec).toBeNull();
        expect(qc.coaDiscrepancyNote).toBeNull();
      }
    });

    it("ties certificate mismatches to corrective-action follow-through", () => {
      const mismatches = demoQualityChecks.filter(
        (qc) => qc.coaStatus === "mismatch"
      );
      const linked = demoSupplierCorrectiveActions.filter((action) =>
        mismatches.some((qc) => qc.id === action.qualityCheckId)
      );
      expect(linked.length).toBeGreaterThanOrEqual(1);
    });
  });

  it("forecast confidence ranges are sensible", () => {
    for (const f of demoDemandForecasts) {
      expect(f.confidenceLower).toBeLessThan(f.forecastedDemand);
      expect(f.forecastedDemand).toBeLessThan(f.confidenceUpper);
      expect(["up", "down", "stable"]).toContain(f.trend);
    }
  });

  it("metrics values are internally consistent", () => {
    expect(demoMetrics.totalProducts).toBe(demoProducts.length);
    expect(demoMetrics.activeSuppliers).toBe(demoSuppliers.length);
    const lowStockCount = demoInventory.filter(
      (item) => item.quantityOnHand <= item.reorderPoint
    ).length;
    expect(demoMetrics.lowStockItems).toBe(lowStockCount);
    expect(demoMetrics.forecastAccuracy).toBeGreaterThan(0);
    expect(demoMetrics.forecastAccuracy).toBeLessThanOrEqual(100);
    expect(demoMetrics.qualityPassRate).toBeGreaterThan(0);
    expect(demoMetrics.qualityPassRate).toBeLessThanOrEqual(100);
  });

  it("inventory values are positive and reorder points sensible", () => {
    for (const item of demoInventory) {
      expect(item.quantityOnHand).toBeGreaterThanOrEqual(0);
      expect(item.reorderPoint).toBeGreaterThan(0);
      expect(item.reorderQuantity).toBeGreaterThan(0);
      expect(item.quantityReserved).toBeLessThanOrEqual(item.quantityOnHand);
    }
  });

  it("supplier risk exposures reference known products and suppliers", () => {
    const productIds = new Set(demoProducts.map((p) => p.id));
    const supplierIds = new Set(demoSuppliers.map((s) => s.id));

    for (const risk of demoSupplierRiskExposures) {
      expect(
        supplierIds.has(risk.supplierId),
        `Risk ${risk.id} has unknown supplier ${risk.supplierId}`
      ).toBe(true);
      expect(
        productIds.has(risk.productId),
        `Risk ${risk.id} has unknown product ${risk.productId}`
      ).toBe(true);
    }
  });

  it("high supplier risks include concrete mitigation and review dates", () => {
    const highRisks = demoSupplierRiskExposures.filter((risk) =>
      ["high", "critical"].includes(risk.severity)
    );

    expect(highRisks.length).toBeGreaterThan(0);
    for (const risk of highRisks) {
      expect(risk.probability).toBeGreaterThanOrEqual(50);
      expect(risk.probability).toBeLessThanOrEqual(100);
      expect(risk.mitigation.length).toBeGreaterThan(40);
      expect(new Date(risk.lastReviewed).toString()).not.toBe("Invalid Date");
    }
  });

  it("maps tariff and concentration exposure beyond first-tier suppliers", () => {
    const upstreamRisks = demoSupplierRiskExposures.filter(
      (risk) => risk.tier !== "tier_1"
    );
    const riskTypes = new Set(upstreamRisks.map((risk) => risk.riskType));

    expect(upstreamRisks.length).toBeGreaterThanOrEqual(2);
    expect(riskTypes.has("tariff_exposure")).toBe(true);
    expect(riskTypes.has("concentration_risk")).toBe(true);
  });

  it("covers all six SupplierRiskType values with at least one demo risk record each", () => {
    const riskTypes = new Set(
      demoSupplierRiskExposures.map((risk) => risk.riskType)
    );
    expect(riskTypes.has("tariff_exposure")).toBe(true);
    expect(riskTypes.has("subtier_visibility")).toBe(true);
    expect(riskTypes.has("concentration_risk")).toBe(true);
    expect(riskTypes.has("lead_time_volatility")).toBe(true);
    expect(riskTypes.has("capacity_bottleneck")).toBe(true);
    expect(riskTypes.has("financial_distress")).toBe(true);
    expect(riskTypes.size).toBe(6);
  });

  it("turns supplier risks into time-bound regional reconfiguration plans", () => {
    const highRisks = demoSupplierRiskExposures.filter((risk) =>
      ["high", "critical"].includes(risk.severity)
    );

    expect(highRisks.length).toBeGreaterThan(0);
    for (const risk of demoSupplierRiskExposures) {
      expect(risk.responseWindowDays).toBeGreaterThan(0);
      expect(risk.responseWindowDays).toBeLessThanOrEqual(14);
      expect(risk.regionalFallback.length).toBeGreaterThan(60);
      expect(risk.decisionOwner).toContain(",");
    }

    for (const risk of highRisks) {
      expect(risk.responseWindowDays).toBeLessThanOrEqual(8);
      expect(risk.regionalFallback).not.toContain("TBD");
    }
  });

  it("lead time volatility exposure is mapped beyond first-tier suppliers", () => {
    const upstreamVolatility = demoSupplierRiskExposures.filter(
      (risk) =>
        risk.riskType === "lead_time_volatility" && risk.tier !== "tier_1"
    );

    expect(upstreamVolatility.length).toBeGreaterThanOrEqual(1);
    for (const risk of upstreamVolatility) {
      expect(risk.probability).toBeGreaterThanOrEqual(50);
      expect(risk.mitigation.length).toBeGreaterThan(40);
      expect(new Date(risk.lastReviewed).toString()).not.toBe("Invalid Date");
    }
  });

  it("capacity bottlenecks carry accountable recovery plans", () => {
    const bottleneckRisks = demoSupplierRiskExposures.filter(
      (risk) => risk.riskType === "capacity_bottleneck"
    );

    expect(bottleneckRisks.length).toBeGreaterThanOrEqual(1);
    for (const risk of bottleneckRisks) {
      expect(["tier_2", "tier_3"]).toContain(risk.tier);
      expect(["high", "critical"]).toContain(risk.severity);
      expect(risk.responseWindowDays).toBeLessThanOrEqual(5);
      expect(risk.regionalFallback.toLowerCase()).toMatch(
        /capacity|allocation|partner|source/
      );
      expect(risk.decisionOwner).toContain(",");
    }
  });

  it("escalates converging supplier financial-distress signals quickly", () => {
    const financialRisks = demoSupplierRiskExposures.filter(
      (risk) => risk.riskType === "financial_distress"
    );

    expect(financialRisks.length).toBeGreaterThanOrEqual(1);
    for (const risk of financialRisks) {
      const supplier = demoSuppliers.find((item) => item.id === risk.supplierId);
      const evidence = `${risk.impact} ${risk.mitigation}`.toLowerCase();

      expect(supplier?.status).toBe("under_review");
      expect(["high", "critical"]).toContain(risk.severity);
      expect(risk.responseWindowDays).toBeLessThanOrEqual(5);
      expect(evidence).toMatch(/credit|liquidity|payment/);
      expect(new Date(risk.lastReviewed).toString()).not.toBe("Invalid Date");
    }
  });

  it("pairs financial-distress alerts with owned continuity actions", () => {
    const financialRisks = demoSupplierRiskExposures.filter(
      (risk) => risk.riskType === "financial_distress"
    );

    for (const risk of financialRisks) {
      expect(risk.regionalFallback.length).toBeGreaterThan(80);
      expect(risk.regionalFallback.toLowerCase()).toMatch(
        /backup|alternate|partner|source/
      );
      expect(risk.decisionOwner).toContain(",");
      expect(risk.mitigation.toLowerCase()).toMatch(
        /exposure|tooling|alternate|continuity/
      );
    }
  });

  describe("purchase orders -- execution tracking", () => {
    it("has at least 5 purchase orders", () => {
      expect(demoPurchaseOrders.length).toBeGreaterThanOrEqual(5);
    });

    it("every purchase order references a valid product and supplier", () => {
      const productIds = new Set(demoProducts.map((p) => p.id));
      const supplierIds = new Set(demoSuppliers.map((s) => s.id));

      for (const po of demoPurchaseOrders) {
        expect(
          productIds.has(po.productId),
          `PO ${po.id} has unknown product ${po.productId}`
        ).toBe(true);
        expect(
          supplierIds.has(po.supplierId),
          `PO ${po.id} has unknown supplier ${po.supplierId}`
        ).toBe(true);
      }
    });

    it("purchase order statuses are valid", () => {
      const validStatuses = [
        "pending",
        "confirmed",
        "in_transit",
        "received",
        "delayed",
      ];
      for (const po of demoPurchaseOrders) {
        expect(validStatuses).toContain(po.status);
      }
    });

    it("delay-risk fields use valid intervention labels", () => {
      const validDelayRisks = ["none", "watch", "at_risk", "delayed"];
      const validMitigationActions = [
        "none",
        "expedite_carrier",
        "reroute_lane",
        "split_shipment",
        "supplier_recovery_call",
      ];

      for (const po of demoPurchaseOrders) {
        expect(validDelayRisks).toContain(po.delayRisk);
        expect(validMitigationActions).toContain(po.mitigationAction);
        expect(po.estimatedDelayDays).toBeGreaterThanOrEqual(0);
      }
    });

    it("tracks customs clearance risk for cross-border purchase orders", () => {
      const validCustomsStatuses = [
        "domestic",
        "documents_ready",
        "broker_review",
        "customs_hold",
      ];
      const reviewRequiredStatuses = ["broker_review", "customs_hold"];

      for (const po of demoPurchaseOrders) {
        expect(validCustomsStatuses).toContain(po.customsClearanceStatus);

        if (reviewRequiredStatuses.includes(po.customsClearanceStatus)) {
          expect(po.customsBrokerEta).not.toBeNull();
          expect(new Date(po.customsBrokerEta!).toString()).not.toBe(
            "Invalid Date"
          );
          expect(po.customsDelayReason?.length ?? 0).toBeGreaterThan(60);
          expect(po.mitigationAction).not.toBe("none");
          expect(po.estimatedDelayDays).toBeGreaterThan(0);
        }
      }
    });

    it("keeps cleared or domestic purchase orders free of customs-hold reasons", () => {
      const clearedOrders = demoPurchaseOrders.filter((po) =>
        ["domestic", "documents_ready"].includes(po.customsClearanceStatus)
      );

      expect(clearedOrders.length).toBeGreaterThanOrEqual(2);
      for (const po of clearedOrders) {
        expect(po.customsDelayReason).toBeNull();
        if (po.customsClearanceStatus === "domestic") {
          expect(po.customsBrokerEta).toBeNull();
        }
        if (po.status === "received") {
          expect(po.customsClearanceStatus).not.toBe("customs_hold");
        }
      }
    });

    it("quantifies tariff exposure for trade-policy and customs review", () => {
      const reviewStatuses = new Set(["broker_review", "customs_hold"]);
      const domesticOrders = demoPurchaseOrders.filter(
        (po) => po.customsClearanceStatus === "domestic"
      );
      const reviewOrders = demoPurchaseOrders.filter((po) =>
        reviewStatuses.has(po.customsClearanceStatus)
      );

      expect(domesticOrders.length).toBeGreaterThanOrEqual(1);
      expect(reviewOrders.length).toBeGreaterThanOrEqual(2);

      for (const po of demoPurchaseOrders) {
        expect(po.countryOfOrigin.length).toBeGreaterThan(2);
        expect(po.tariffRatePercent).toBeGreaterThanOrEqual(0);
        expect(po.tariffRatePercent).toBeLessThanOrEqual(50);
        expect(po.estimatedTariffExposure).toBeGreaterThanOrEqual(0);
        const expectedExposure =
          (po.quantity * po.unitPrice * po.tariffRatePercent) / 100;
        expect(po.estimatedTariffExposure).toBeCloseTo(expectedExposure, 2);
      }

      for (const po of domesticOrders) {
        expect(po.tariffRatePercent).toBe(0);
        expect(po.estimatedTariffExposure).toBe(0);
      }

      for (const po of reviewOrders) {
        expect(po.countryOfOrigin).not.toBe("United States");
        expect(po.estimatedTariffExposure).toBeGreaterThan(1000);
        expect(po.customsDelayReason?.toLowerCase()).toMatch(
          /origin|duty|certificate|tariff/
        );
      }
    });

    it("flags disrupted orders with carrier updates and mitigation actions", () => {
      const disruptedOrders = demoPurchaseOrders.filter((po) =>
        ["at_risk", "delayed"].includes(po.delayRisk)
      );

      expect(disruptedOrders.length).toBeGreaterThanOrEqual(2);
      expect(
        disruptedOrders.some((po) =>
          ["reroute_lane", "split_shipment", "expedite_carrier"].includes(
            po.mitigationAction
          )
        )
      ).toBe(true);

      for (const po of disruptedOrders) {
        expect(po.mitigationAction).not.toBe("none");
        expect(po.estimatedDelayDays).toBeGreaterThan(0);
        expect(po.lastCarrierUpdate).not.toBeNull();
        expect(new Date(po.lastCarrierUpdate!).toString()).not.toBe(
          "Invalid Date"
        );
      }
    });

    it("received orders have actualDeliveryDate set", () => {
      const received = demoPurchaseOrders.filter(
        (po) => po.status === "received"
      );
      expect(received.length).toBeGreaterThanOrEqual(1);
      for (const po of received) {
        expect(po.actualDeliveryDate).not.toBeNull();
        expect(new Date(po.actualDeliveryDate!).toString()).not.toBe(
          "Invalid Date"
        );
        expect(po.delayRisk).toBe("none");
        expect(po.mitigationAction).toBe("none");
        expect(po.estimatedDelayDays).toBe(0);
      }
    });

    it("non-received orders have null actualDeliveryDate", () => {
      const notReceived = demoPurchaseOrders.filter(
        (po) => po.status !== "received"
      );
      expect(notReceived.length).toBeGreaterThanOrEqual(1);
      for (const po of notReceived) {
        expect(po.actualDeliveryDate).toBeNull();
      }
    });

    it("pendingOrders metric matches non-received, non-cancelled count", () => {
      const pendingStatuses = new Set([
        "pending",
        "confirmed",
        "in_transit",
        "delayed",
      ]);
      const count = demoPurchaseOrders.filter((po) =>
        pendingStatuses.has(po.status)
      ).length;
      expect(demoMetrics.pendingOrders).toBe(count);
    });

    it("delayed orders have expectedDeliveryDate in the past", () => {
      const delayed = demoPurchaseOrders.filter(
        (po) => po.status === "delayed"
      );
      expect(delayed.length).toBeGreaterThanOrEqual(1);
      for (const po of delayed) {
        expect(new Date(po.expectedDeliveryDate).toString()).not.toBe(
          "Invalid Date"
        );
        expect(new Date(po.expectedDeliveryDate).getTime()).toBeLessThan(
          Date.now()
        );
      }
    });
  });
});

describe("Supply Chain AI -- inventory lot management (FIFO & expiration)", () => {
  it("has demo inventory lots defined", () => {
    expect(demoInventoryLots.length).toBeGreaterThanOrEqual(8);
  });

  it("every lot has valid segregation status", () => {
    const validStatuses = new Set(["segregated", "mixed_lot_alert", "pending_review"]);
    for (const lot of demoInventoryLots) {
      expect(validStatuses.has(lot.segregationStatus)).toBe(true);
    }
  });

  it("lot expiration dates are in ISO 8601 format", () => {
    for (const lot of demoInventoryLots) {
      const date = new Date(lot.expirationDate);
      expect(date.toString()).not.toBe("Invalid Date");
      expect(lot.expirationDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("lot quantities match segregation and FIFO expectations", () => {
    for (const lot of demoInventoryLots) {
      expect(lot.quantityOnHand).toBeGreaterThan(0);
      expect(lot.quantityReserved).toBeLessThanOrEqual(lot.quantityOnHand);
      expect(lot.fifoSequence).toBeGreaterThan(0);
    }
  });

  it("nearing-expiration lots are flagged for review", () => {
    const today = new Date("2026-08-08");
    const reviewNeededLots = demoInventoryLots.filter((lot) => {
      const expiration = new Date(lot.expirationDate);
      const daysToExpiry = Math.floor((expiration.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      return daysToExpiry <= 45 && daysToExpiry > 0;
    });
    expect(reviewNeededLots.length).toBeGreaterThan(0);
  });

  it("mixed-lot pallets alert on non-segregated inventory", () => {
    const mixedLots = demoInventoryLots.filter(
      (lot) => lot.segregationStatus === "mixed_lot_alert"
    );
    expect(mixedLots.length).toBeGreaterThanOrEqual(1);
    for (const lot of mixedLots) {
      expect(lot.quantityOnHand).toBeGreaterThan(0);
    }
  });

  it("every lot links to an existing inventory item", () => {
    const itemIds = new Set(demoInventory.map((item) => item.id));
    for (const lot of demoInventoryLots) {
      expect(itemIds.has(lot.inventoryItemId)).toBe(true);
    }
  });

  it("FEFO pick order prioritizes the earliest-expiring lot over FIFO arrival order", () => {
    const solderOrder = getFefoPickOrder(demoInventoryLots, "inv_013");
    expect(solderOrder.map((lot) => lot.lotCode)).toEqual([
      "SLD-013-LOT-Q",
      "SLD-013-LOT-P",
    ]);
    expect(solderOrder[0].expirationDate).toBe("2026-08-20");
    expect(solderOrder[0].fifoSequence).toBe(2);
  });

  it("rotation conflicts are flagged when a later-arrived lot expires sooner", () => {
    const conflicts = getLotRotationConflicts(demoInventoryLots);
    const solderConflicts = conflicts.filter(
      (conflict) => conflict.inventoryItemId === "inv_013"
    );
    expect(solderConflicts.length).toBe(2);
    const aluminumConflicts = conflicts.filter(
      (conflict) => conflict.inventoryItemId === "inv_001"
    );
    expect(aluminumConflicts.length).toBe(0);
  });

  it("FEFO order respects expiration dates for every multi-lot item", () => {
    const itemIds = [
      ...new Set(demoInventoryLots.map((lot) => lot.inventoryItemId)),
    ];
    for (const itemId of itemIds) {
      const order = getFefoPickOrder(demoInventoryLots, itemId);
      const dates = order.map((lot) => lot.expirationDate);
      expect(dates).toEqual([...dates].sort());
    }
  });

  describe("expiry-gated FEFO picking", () => {
    it("blocks lots below the shipment shelf-life floor even when raw FEFO ranks them first", () => {
      const rawOrder = getFefoPickOrder(demoInventoryLots, "inv_013");
      const gated = getExpirySafeFefoOrder(
        demoInventoryLots,
        "inv_013",
        DEMO_AS_OF_DATE
      );

      expect(rawOrder.map((lot) => lot.lotCode)).toEqual([
        "SLD-013-LOT-Q",
        "SLD-013-LOT-P",
      ]);
      expect(gated.blockedLots.map((blockedLot) => blockedLot.lotCode)).toEqual([
        "SLD-013-LOT-Q",
      ]);
      expect(gated.pickOrder.map((lot) => lot.lotCode)).toEqual([
        "SLD-013-LOT-P",
      ]);
    });

    it("keeps FEFO order among lots that clear the shelf-life floor", () => {
      const gated = getExpirySafeFefoOrder(
        demoInventoryLots,
        "inv_001",
        DEMO_AS_OF_DATE
      );

      expect(gated.blockedLots).toHaveLength(0);
      expect(gated.pickOrder.map((lot) => lot.lotCode)).toEqual([
        "ALU-001-LOT-A",
        "ALU-001-LOT-B",
      ]);
    });

    it("reports days-to-expiration for blocked lots so disposition review stays evidence-backed", () => {
      const gated = getExpirySafeFefoOrder(
        demoInventoryLots,
        "inv_013",
        DEMO_AS_OF_DATE
      );
      const blockedLot = gated.blockedLots.find(
        (blocked) => blocked.lotCode === "SLD-013-LOT-Q"
      );

      expect(blockedLot).toBeDefined();
      expect(blockedLot?.daysToExpiration).toBe(12);
      expect(blockedLot?.daysToExpiration ?? 0).toBeLessThan(
        blockedLot?.shelfLifeFloorDays ?? 0
      );
    });

    it("blocks lots without verified expiration capture at receiving", () => {
      const gated = getExpirySafeFefoOrder(
        demoInventoryLots,
        "inv_005",
        DEMO_AS_OF_DATE
      );

      expect(gated.pickOrder).toHaveLength(0);
      expect(gated.blockedLots).toHaveLength(1);
      expect(gated.blockedLots[0]?.lotCode).toBe("PCB-005-LOT-R");
      expect(gated.blockedLots[0]?.expirationCaptureStatus).toBe(
        "pending_review"
      );
      expect(gated.blockedLots[0]?.reason).toMatch(/receiving|verify/i);
    });

    it("blocks missing expiration dates instead of sorting them into a pick list", () => {
      const baseLot = demoInventoryLots.find((lot) => lot.id === "lot_001")!;
      const missingDateLot = {
        ...baseLot,
        id: "lot_missing_expiry",
        lotCode: "ALU-001-LOT-MISSING",
        expirationDate: "",
        expirationCaptureStatus: "missing" as const,
      };
      const gated = getExpirySafeFefoOrder(
        [missingDateLot],
        missingDateLot.inventoryItemId,
        DEMO_AS_OF_DATE
      );

      expect(gated.pickOrder).toHaveLength(0);
      expect(gated.blockedLots[0]).toMatchObject({
        expirationCaptureStatus: "missing",
        daysToExpiration: null,
      });
      expect(gated.blockedLots[0]?.reason).toMatch(/not captured at receiving/i);
    });

    it("keeps every unverified receiving lot out of FEFO picks and allocations", () => {
      const unverifiedLots = demoInventoryLots.filter(
        (lot) => lot.expirationCaptureStatus !== "verified"
      );

      expect(unverifiedLots.length).toBeGreaterThan(0);
      for (const lot of unverifiedLots) {
        const gated = getExpirySafeFefoOrder(
          demoInventoryLots,
          lot.inventoryItemId,
          DEMO_AS_OF_DATE
        );
        const allocation = allocateFefoPicks(
          demoInventoryLots,
          lot.inventoryItemId,
          lot.quantityOnHand,
          DEMO_AS_OF_DATE
        );

        expect(gated.pickOrder.some((candidate) => candidate.id === lot.id)).toBe(
          false
        );
        expect(
          gated.blockedLots.some((blocked) => blocked.lotId === lot.id)
        ).toBe(true);
        expect(
          allocation.allocationLines.some((line) => line.lotId === lot.id)
        ).toBe(false);
      }
    });

    it("requires every demo lot to define a positive shipment shelf-life floor", () => {
      for (const lot of demoInventoryLots) {
        expect(lot.shelfLifeFloorDays).toBeGreaterThan(0);
      }
    });
  });

  describe("near-expiry disposition review", () => {
    it("returns near-expiry lots in soonest-expiring order with disposition state", () => {
      const queue = getNearExpiryDispositionQueue(
        demoInventoryLots,
        DEMO_AS_OF_DATE,
        45
      );

      expect(queue.map((item) => item.lotCode)).toEqual([
        "SLD-013-LOT-Q",
        "SLD-013-LOT-P",
      ]);
      expect(queue.map((item) => item.daysToExpiration)).toEqual([12, 38]);
      expect(queue.map((item) => item.dispositionStatus)).toEqual([
        "review_due",
        "approved_for_use",
      ]);
    });

    it("requires evidence for a near-expiry disposition that releases stock", () => {
      const queue = getNearExpiryDispositionQueue(
        demoInventoryLots,
        DEMO_AS_OF_DATE,
        45
      );
      const reviewDue = queue.filter(
        (item) => item.dispositionStatus === "review_due"
      );
      const released = queue.filter(
        (item) => item.dispositionStatus === "approved_for_use"
      );

      expect(reviewDue).toHaveLength(1);
      expect(reviewDue[0]?.dispositionEvidence).toBeNull();
      expect(released).toHaveLength(1);
      expect(released[0]?.dispositionEvidence?.length ?? 0).toBeGreaterThan(60);
    });
  });

  describe("quantity-aware FEFO allocation", () => {
    it("splits a pick across multiple lots in FEFO order when one lot cannot cover the request", () => {
      const allocation = allocateFefoPicks(
        demoInventoryLots,
        "inv_006",
        15000,
        DEMO_AS_OF_DATE
      );

      expect(allocation.allocationLines).toHaveLength(2);
      expect(allocation.allocationLines[0]).toMatchObject({
        lotCode: "CAP-006-LOT-Y",
        allocatedQuantity: 8000,
      });
      expect(allocation.allocationLines[1]).toMatchObject({
        lotCode: "CAP-006-LOT-X",
        allocatedQuantity: 7000,
      });
      expect(allocation.allocatedQuantity).toBe(15000);
      expect(allocation.shortfall).toBe(0);
      expect(allocation.blockedLots).toHaveLength(0);
      expect(allocation.segregationBlockedLots).toHaveLength(0);
    });

    it("never allocates reserved quantities and surfaces the uncovered remainder", () => {
      const allocation = allocateFefoPicks(
        demoInventoryLots,
        "inv_006",
        20000,
        DEMO_AS_OF_DATE
      );

      expect(allocation.allocatedQuantity).toBe(17000);
      expect(allocation.shortfall).toBe(3000);
      for (const line of allocation.allocationLines) {
        expect(line.allocatedQuantity).toBeLessThanOrEqual(
          line.availableQuantity
        );
      }
    });

    it("reports a shortfall when expiry-gated availability cannot cover the request", () => {
      const allocation = allocateFefoPicks(
        demoInventoryLots,
        "inv_013",
        100,
        DEMO_AS_OF_DATE
      );

      expect(allocation.allocationLines.map((line) => line.lotCode)).toEqual([
        "SLD-013-LOT-P",
      ]);
      expect(allocation.allocatedQuantity).toBe(80);
      expect(allocation.shortfall).toBe(20);
      expect(
        allocation.blockedLots.map((blockedLot) => blockedLot.lotCode)
      ).toEqual(["SLD-013-LOT-Q"]);
    });

    it("excludes mixed-lot pallets from automatic allocation", () => {
      const allocation = allocateFefoPicks(
        demoInventoryLots,
        "inv_003",
        1200,
        DEMO_AS_OF_DATE
      );

      expect(allocation.allocationLines.map((line) => line.lotCode)).toEqual([
        "COP-003-LOT-1",
      ]);
      expect(allocation.allocatedQuantity).toBe(900);
      expect(allocation.shortfall).toBe(300);
      expect(allocation.segregationBlockedLots).toHaveLength(1);
      expect(allocation.segregationBlockedLots[0]).toMatchObject({
        lotCode: "COP-003-LOT-2",
        segregationStatus: "mixed_lot_alert",
      });
      expect(allocation.segregationBlockedLots[0].reason).toMatch(
        /lot separation|mixed-lot/i
      );
    });

    it("preserves lot-level traceability in allocation lines", () => {
      const allocation = allocateFefoPicks(
        demoInventoryLots,
        "inv_006",
        15000,
        DEMO_AS_OF_DATE
      );
      const lotsById = new Map(
        demoInventoryLots.map((lot) => [lot.id, lot])
      );

      expect(new Set(allocation.allocationLines.map((line) => line.lotId)).size).toBe(
        allocation.allocationLines.length
      );
      for (const line of allocation.allocationLines) {
        expect(lotsById.get(line.lotId)).toMatchObject({
          lotCode: line.lotCode,
          expirationDate: line.expirationDate,
        });
      }
    });
  });

});
