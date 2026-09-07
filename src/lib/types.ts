export type ProductCategory =
  | "raw_materials"
  | "components"
  | "finished_goods"
  | "packaging"
  | "consumables";

export type SupplierStatus = "active" | "under_review" | "suspended";

export type QualityResult = "pass" | "fail" | "conditional_pass";

export type CoAVerificationStatus = "verified" | "mismatch" | "pending";

export type DemandTrend = "up" | "down" | "stable";

export type SupplierRiskType =
  | "tariff_exposure"
  | "subtier_visibility"
  | "concentration_risk"
  | "lead_time_volatility"
  | "capacity_bottleneck"
  | "financial_distress";

export type SupplierRiskSeverity = "low" | "medium" | "high" | "critical";

export type SupplierTier = "tier_1" | "tier_2" | "tier_3";

export interface Product {
  id: string;
  name: string;
  sku: string;
  category: ProductCategory;
  unitPrice: number;
  leadTimeDays: number;
  minStockLevel: number;
  supplierId: string;
}

export interface Supplier {
  id: string;
  name: string;
  code: string;
  performanceScore: number;
  onTimeDeliveryRate: number;
  qualityRating: number;
  activeContracts: number;
  totalOrders: number;
  leadTimeAvg: number;
  status: SupplierStatus;
}

export type LotSegregationStatus = "segregated" | "mixed_lot_alert" | "pending_review";

export type LotExpirationCaptureStatus = "verified" | "pending_review" | "missing";

export type LotDispositionStatus =
  | "not_required"
  | "review_due"
  | "approved_for_use"
  | "return_to_supplier"
  | "write_off";

export interface InventoryLot {
  id: string;
  inventoryItemId: string;
  lotCode: string;
  batchNumber: string;
  expirationDate: string;
  expirationCaptureStatus: LotExpirationCaptureStatus;
  receivedDate: string;
  quantityOnHand: number;
  quantityReserved: number;
  fifoSequence: number;
  segregationStatus: LotSegregationStatus;
  shelfLifeFloorDays: number;
  dispositionStatus: LotDispositionStatus;
  dispositionEvidence: string | null;
}

export interface NearExpiryDisposition {
  lotId: string;
  lotCode: string;
  daysToExpiration: number;
  dispositionStatus: LotDispositionStatus;
  dispositionEvidence: string | null;
}

export interface LotRotationConflict {
  inventoryItemId: string;
  lotId: string;
  fifoSequence: number;
  fefoRank: number;
}

export interface ExpiryBlockedLot {
  lotId: string;
  lotCode: string;
  expirationCaptureStatus: LotExpirationCaptureStatus;
  daysToExpiration: number | null;
  shelfLifeFloorDays: number;
  reason: string;
}

export interface ExpirySafeFefoResult {
  pickOrder: InventoryLot[];
  blockedLots: ExpiryBlockedLot[];
}

export interface FefoAllocationLine {
  lotId: string;
  lotCode: string;
  expirationDate: string;
  allocatedQuantity: number;
  availableQuantity: number;
}

export interface FefoSegregationBlock {
  lotId: string;
  lotCode: string;
  segregationStatus: LotSegregationStatus;
  reason: string;
}

export interface FefoAllocationResult {
  inventoryItemId: string;
  requestedQuantity: number;
  allocatedQuantity: number;
  shortfall: number;
  allocationLines: FefoAllocationLine[];
  blockedLots: ExpiryBlockedLot[];
  segregationBlockedLots: FefoSegregationBlock[];
}

export interface InventoryItem {
  id: string;
  productId: string;
  warehouseLocation: string;
  quantityOnHand: number;
  quantityReserved: number;
  reorderPoint: number;
  reorderQuantity: number;
  lastRestocked: string;
  daysUntilStockout: number | null;
  lots?: InventoryLot[];
}

export interface QualityCheck {
  id: string;
  productId: string;
  supplierId: string;
  batchNumber: string;
  inspectionDate: string;
  result: QualityResult;
  defectRate: number;
  inspectorName: string;
  coaStatus: CoAVerificationStatus;
  coaClaimedSpec: string | null;
  coaDiscrepancyNote: string | null;
  notes: string;
}

export type CorrectiveActionStatus =
  | "supplier_response_due"
  | "verification_pending"
  | "closed";

export type CorrectiveActionEffectiveness =
  | "scheduled"
  | "effective"
  | "ineffective";

export type CorrectiveActionObservationUnit =
  | "steel_heats"
  | "first_article_inspections"
  | "receiving_lots";

export type CorrectiveActionInventoryHoldStatus =
  | "hold_active"
  | "disposition_pending"
  | "released";

export type CorrectiveActionInventoryPickStatus = "blocked" | "cleared";

export interface SupplierCorrectiveAction {
  id: string;
  qualityCheckId: string;
  supplierId: string;
  status: CorrectiveActionStatus;
  owner: string;
  dueDate: string;
  containmentAction: string;
  affectedInventoryScope: string;
  inventoryHoldStatus: CorrectiveActionInventoryHoldStatus;
  inventoryHoldLocation: string;
  inventoryPickStatus: CorrectiveActionInventoryPickStatus;
  inventoryReleaseEvidence: string | null;
  rootCause: string;
  effectivenessReviewDate: string;
  effectivenessCriteria: string;
  effectivenessStatus: CorrectiveActionEffectiveness;
  effectivenessObservationUnit: CorrectiveActionObservationUnit;
  effectivenessObservationsRequired: number;
  effectivenessObservationsCompleted: number;
  repeatDefectsObserved: number;
  observationProgressLabel: string;
  verificationEvidence: string | null;
}

export interface DemandForecast {
  id: string;
  productId: string;
  month: string;
  forecastedDemand: number;
  actualDemand: number | null;
  confidenceLower: number;
  confidenceUpper: number;
  trend: DemandTrend;
}

export interface SupplierRiskExposure {
  id: string;
  supplierId: string;
  productId: string;
  riskType: SupplierRiskType;
  severity: SupplierRiskSeverity;
  region: string;
  tier: SupplierTier;
  probability: number;
  responseWindowDays: number;
  regionalFallback: string;
  decisionOwner: string;
  impact: string;
  mitigation: string;
  lastReviewed: string;
}

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "in_transit"
  | "received"
  | "delayed";

export type OrderDelayRisk = "none" | "watch" | "at_risk" | "delayed";

export type OrderMitigationAction =
  | "none"
  | "expedite_carrier"
  | "reroute_lane"
  | "split_shipment"
  | "supplier_recovery_call";

export type CustomsClearanceStatus =
  | "domestic"
  | "documents_ready"
  | "broker_review"
  | "customs_hold";

export interface PurchaseOrder {
  id: string;
  productId: string;
  supplierId: string;
  quantity: number;
  unitPrice: number;
  countryOfOrigin: string;
  tariffRatePercent: number;
  estimatedTariffExposure: number;
  status: OrderStatus;
  orderDate: string;
  expectedDeliveryDate: string;
  actualDeliveryDate: string | null;
  delayRisk: OrderDelayRisk;
  mitigationAction: OrderMitigationAction;
  lastCarrierUpdate: string | null;
  estimatedDelayDays: number;
  customsClearanceStatus: CustomsClearanceStatus;
  customsBrokerEta: string | null;
  customsDelayReason: string | null;
}

export interface SupplyChainMetrics {
  totalProducts: number;
  activeSuppliers: number;
  totalInventoryValue: number;
  forecastAccuracy: number;
  lowStockItems: number;
  qualityPassRate: number;
  onTimeDeliveryAvg: number;
  pendingOrders: number;
}
