// The FIXED list of remarks the system writes by itself (never typed by a
// user). The Main Admin can change the wording of each one on the System
// Remarks screen, but cannot add or delete them: the list lives here.
//
//   {{name}}   - replaced with the value
//   [[ ... ]]  - optional part, left out when a value inside it is empty
//
// Each definition: key, name, group, usedIn (where the text is stored /
// shown), placeholders [{ key, label, sample }], defaultText.

const GROUPS = Object.freeze({
  INVOICE: "Invoice audit (System Remarks column)",
  DEVIATION: "Deviation remarks",
  TIMELINE: "Approval timeline",
  HISTORY: "Record history (masters, vendors, contracts)",
});

const INVOICE_REMARKS = "Invoice > System Remarks, approval emails, Reports, discrepancy notification";
const RATE_NOTE = "Inside the audit remark: how the contract freight was worked out";

const P = (key, label, sample) => ({ key, label, sample });
const cityP = P("city", "Destination / pick-up city", "Mumbai");
const vehicleP = P("vehicleType", "Vehicle type", "20 FT Container");
const panP = P("pan", "Vendor PAN", "AABCE1234F");
const billedP = P("billedAmount", "Billed amount", "Rs 12500.00");
const expectedP = P("expectedAmount", "Contract amount", "Rs 12000.00");
const contractAmountP = P("contractAmount", "Contract amount", "Rs 150.00");
const weightP = P("weight", "Chargeable weight (KG)", "850");
const rateP = P("rate", "Contract rate", "Rs 8.50");
const categoryP = P("category", "ODA category", "B");
const chargeP = P("chargeName", "Charge", "Docket / bilty charge");
const userP = P("user", "User (e-mail)", "ravi.patel@rubamin.com");
const dateTimeP = P("dateTime", "Date and time", "01 Dec 2026, 10:30");
const detailP = P("detail", "Extra detail (may be blank)", "Bulk upload");
const assigneesP = P("assignees", "Users the step went to", "Payal Chokshi, Sanjay Dudhoria");
const approverP = P("approver", "Approver", "Payal Chokshi");

const DEFINITIONS = [
  // ---------------- Invoice audit ----------------
  {
    key: "invoice_remark",
    name: "Invoice system remark (full text)",
    group: GROUPS.INVOICE,
    usedIn: `${INVOICE_REMARKS}. Puts the audit result, the deviation remark and the edit stamp together.`,
    placeholders: [
      P("auditRemark", "Audit result (texts below)", "Discrepancy detected! Expected rate: Rs 12000.00, Billed: Rs 12500.00, Variance: Rs 500.00."),
      P("deviationRemark", "Deviation remark (blank when billed is within contract)", "Deviation: billed Rs 12500.00 against contract value Rs 12000.00 - Rs 500.00 (4.17%) above contract."),
      P("editedBy", "Edited by (blank on a new invoice)", "ravi.patel@rubamin.com"),
      dateTimeP,
    ],
    defaultText: "{{auditRemark}}[[ {{deviationRemark}}]][[ | Edited by {{editedBy}} on {{dateTime}}]]",
  },
  {
    key: "audit_passed_ftl",
    name: "Passed - FTL Outbound",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [expectedP, cityP, vehicleP],
    defaultText: "Verification passed against contract rate of {{expectedAmount}} (Destination: '{{city}}', Vehicle Type: '{{vehicleType}}').",
  },
  {
    key: "audit_discrepancy_ftl",
    name: "Discrepancy - FTL Outbound freight above contract",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [expectedP, billedP, P("variance", "Variance", "Rs 500.00")],
    defaultText: "Discrepancy detected! Expected rate: {{expectedAmount}}, Billed: {{billedAmount}}, Variance: {{variance}}.",
  },
  {
    key: "audit_passed_typed",
    name: "Passed - FTL Inbound / PTL / Part Load",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [expectedP, P("rateNote", "How it was worked out", "850 KG x Rs 8.50 / KG (Mumbai)"), P("notes", "Notes (charges accepted at actual; may be blank)", "ODA charge accepted at actual (Rs 300.00).")],
    defaultText: "Verification passed against contract freight of {{expectedAmount}} [{{rateNote}}].[[ {{notes}}]]",
  },
  {
    key: "audit_discrepancy_typed",
    name: "Discrepancy - FTL Inbound / PTL / Part Load",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [P("issues", "Problems found (texts below)", "Freight billed Rs 7500.00 against contract Rs 7225.00 [850 KG x Rs 8.50 / KG (Mumbai)]."), P("notes", "Notes (may be blank)", "")],
    defaultText: "Discrepancy detected! {{issues}}[[ {{notes}}]]",
  },
  {
    key: "audit_no_contract",
    name: "No active contract",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [P("contractType", "Contract type (blank for FTL Outbound)", "PTL Outbound (Per KG)"), panP],
    defaultText: "No active [[{{contractType}} ]]contract found for vendor with PAN '{{pan}}'.",
  },
  {
    key: "audit_vehicle_not_in_master",
    name: "Vehicle type not in master",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [],
    defaultText: "Vehicle type is not available in master.",
  },
  {
    key: "audit_destination_not_in_contract",
    name: "Destination not in contract",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [cityP],
    defaultText: "Destination '{{city}}' is not available in the contract rate matrix.",
  },
  {
    key: "audit_vehicle_no_rate_destination",
    name: "Vehicle type has no rate (FTL Outbound)",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [vehicleP, cityP],
    defaultText: "Vehicle type '{{vehicleType}}' has no rate in the contract for destination '{{city}}'.",
  },
  {
    key: "audit_pickup_not_in_contract",
    name: "Pick-up location not in contract (FTL Inbound)",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [cityP],
    defaultText: "Pick up location '{{city}}' is not available in the contract rate matrix.",
  },
  {
    key: "audit_vehicle_no_rate_pickup",
    name: "Vehicle type has no rate (FTL Inbound)",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [vehicleP, cityP],
    defaultText: "Vehicle type '{{vehicleType}}' has no rate in the contract for '{{city}}'.",
  },
  {
    key: "audit_qty_required",
    name: "Quantity (MT) missing (FTL Inbound)",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [],
    defaultText: "Qty (MT) is required to check the per MT contract rate.",
  },
  {
    key: "audit_weight_above_max",
    name: "Weight above contract limit per LR",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [weightP, P("maxWeight", "Contract limit (KG)", "5000")],
    defaultText: "Chargeable weight {{weight}} KG is above the contract limit of {{maxWeight}} KG per LR.",
  },
  {
    key: "audit_freight_above_contract",
    name: "Freight above contract (FTL Inbound / PTL / Part Load)",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [billedP, contractAmountP, P("rateNote", "How it was worked out", "850 KG x Rs 8.50 / KG (Mumbai)")],
    defaultText: "Freight billed {{billedAmount}} against contract {{contractAmount}} [{{rateNote}}].",
  },
  {
    key: "audit_charge_above_contract",
    name: "Charge above contract (docket / ODA / FOV)",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [chargeP, billedP, contractAmountP],
    defaultText: "{{chargeName}} billed {{billedAmount}} against contract {{contractAmount}}.",
  },
  {
    key: "audit_charge_at_actual",
    name: "Charge accepted at actual (note)",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [chargeP, billedP],
    defaultText: "{{chargeName}} accepted at actual ({{billedAmount}}).",
  },
  {
    key: "audit_oda_category_missing",
    name: "ODA billed without category (Part Load)",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [],
    defaultText: "ODA charge is billed but no ODA category is selected.",
  },
  {
    key: "audit_oda_on_approval",
    name: "ODA category 'on approval' (Part Load)",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [categoryP],
    defaultText: "ODA category {{category}} is 'on approval' as per contract.",
  },
  {
    key: "audit_oda_category_at_actual",
    name: "ODA category accepted at actual (note, Part Load)",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [categoryP, billedP],
    defaultText: "ODA category {{category}} accepted at actual ({{billedAmount}}).",
  },
  {
    key: "audit_oda_above_contract",
    name: "ODA above contract (Part Load)",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [billedP, contractAmountP, categoryP],
    defaultText: "ODA charge billed {{billedAmount}} against contract {{contractAmount}} (category {{category}}).",
  },
  {
    key: "audit_zone_not_covered",
    name: "City not in any zone (Part Load)",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [cityP],
    defaultText: "Delivery city '{{city}}' is not covered by any zone of the contract.",
  },
  {
    key: "audit_zone_no_rate",
    name: "Zone has no rate for the weight (Part Load)",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [P("zone", "Zone", "Z3"), weightP],
    defaultText: "Zone '{{zone}}' has no rate for {{weight}} KG.",
  },
  {
    key: "rate_note_per_mt",
    name: "Rate note - per MT (FTL Inbound)",
    group: GROUPS.INVOICE,
    usedIn: RATE_NOTE,
    placeholders: [P("quantity", "Quantity (MT)", "25"), rateP, cityP, vehicleP],
    defaultText: "{{quantity}} MT x {{rate}} PMT ({{city}}, {{vehicleType}})",
  },
  {
    key: "rate_note_per_kg",
    name: "Rate note - per KG (PTL Outbound)",
    group: GROUPS.INVOICE,
    usedIn: RATE_NOTE,
    placeholders: [weightP, rateP, cityP],
    defaultText: "{{weight}} KG x {{rate}} / KG ({{city}})",
  },
  {
    key: "rate_note_zone",
    name: "Rate note - zone per KG (Part Load)",
    group: GROUPS.INVOICE,
    usedIn: RATE_NOTE,
    placeholders: [weightP, rateP, P("zone", "Zone", "Z3")],
    defaultText: "{{weight}} KG x {{rate}} / KG (zone {{zone}})",
  },
  {
    key: "audit_ad_hoc",
    name: "Ad-Hoc invoice",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [],
    defaultText: "Ad-Hoc invoice - no contract rate to verify, approval required.",
  },
  {
    key: "audit_pre_approved",
    name: "Pre-Approved by uploader",
    group: GROUPS.INVOICE,
    usedIn: INVOICE_REMARKS,
    placeholders: [P("auditRemark", "What the audit found", "Verification passed against contract rate of Rs 12000.00 (Destination: 'Mumbai', Vehicle Type: '20 FT Container').")],
    defaultText: "Marked as Pre-Approved by uploader.[[ {{auditRemark}}]]",
  },

  // ---------------- Deviation ----------------
  {
    key: "deviation_above_contract",
    name: "Deviation - billed above contract value",
    group: GROUPS.DEVIATION,
    usedIn: `${INVOICE_REMARKS}. Added whenever the total billed is above the total contract value (freight + contract charges + charges paid at actual).`,
    placeholders: [billedP, expectedP, P("deviationAmount", "Amount above contract", "Rs 500.00"), P("deviationPercent", "Percent above contract", "4.17%")],
    defaultText: "Deviation: billed {{billedAmount}} against contract value {{expectedAmount}} - {{deviationAmount}} ({{deviationPercent}}) above contract.",
  },
  {
    key: "timeline_approved_with_deviation",
    name: "Approved with deviation (timeline)",
    group: GROUPS.DEVIATION,
    usedIn: "Invoice timeline: an approver approves an invoice whose billed amount is above the contract value.",
    placeholders: [P("deviationAmount", "Amount above contract", "Rs 500.00"), P("deviationPercent", "Percent above contract", "4.17%"), P("onBehalfOf", "On behalf of (may be blank)", ""), P("remarks", "Approver's remarks (may be blank)", "Diesel price hike accepted.")],
    defaultText: "Approved with a deviation of {{deviationAmount}} ({{deviationPercent}}) above contract[[ on behalf of {{onBehalfOf}}]][[: {{remarks}}]].",
  },

  // ---------------- Approval timeline ----------------
  { key: "timeline_draft_created", name: "Saved as draft", group: GROUPS.TIMELINE, usedIn: "Invoice timeline", placeholders: [], defaultText: "Invoice saved as a draft." },
  { key: "timeline_created", name: "Invoice created", group: GROUPS.TIMELINE, usedIn: "Invoice timeline", placeholders: [], defaultText: "Invoice created." },
  { key: "timeline_sent_for_approval", name: "Sent for approval", group: GROUPS.TIMELINE, usedIn: "Invoice timeline", placeholders: [assigneesP], defaultText: "Sent for approval to {{assignees}}." },
  { key: "timeline_shared_for_information", name: "Shared for information", group: GROUPS.TIMELINE, usedIn: "Invoice timeline", placeholders: [assigneesP], defaultText: "Shared for information with {{assignees}}." },
  {
    key: "timeline_approved",
    name: "Approved",
    group: GROUPS.TIMELINE,
    usedIn: "Invoice timeline (no deviation - see Deviation remarks for invoices above contract)",
    placeholders: [P("onBehalfOf", "On behalf of (may be blank)", ""), P("remarks", "Approver's remarks (may be blank)", "OK")],
    defaultText: "Approved[[ on behalf of {{onBehalfOf}}]][[: {{remarks}}]].",
  },
  {
    key: "timeline_rejected",
    name: "Rejected",
    group: GROUPS.TIMELINE,
    usedIn: "Invoice timeline",
    placeholders: [P("onBehalfOf", "On behalf of (may be blank)", ""), P("remarks", "Rejection reason", "Freight is above the contract rate.")],
    defaultText: "Rejected[[ on behalf of {{onBehalfOf}}]][[: {{remarks}}]].",
  },
  { key: "timeline_fully_approved", name: "Fully approved", group: GROUPS.TIMELINE, usedIn: "Invoice timeline", placeholders: [approverP], defaultText: "Invoice fully approved by {{approver}}." },
  { key: "timeline_step_skipped", name: "Step skipped (no users)", group: GROUPS.TIMELINE, usedIn: "Invoice timeline", placeholders: [P("stepOrder", "Step number", "2")], defaultText: "Step {{stepOrder}} has no active users and was skipped." },
  { key: "timeline_no_approvers", name: "No approvers set", group: GROUPS.TIMELINE, usedIn: "Invoice timeline", placeholders: [], defaultText: "No approvers are set in the Approval Matrix for this division and section, or Accounts for this profit center." },
  { key: "timeline_discrepancy_mail", name: "Discrepancy mail sent", group: GROUPS.TIMELINE, usedIn: "Invoice timeline", placeholders: [], defaultText: "Discrepancy mail sent to the user who entered the invoice." },
  { key: "timeline_edited", name: "Invoice edited", group: GROUPS.TIMELINE, usedIn: "Invoice timeline", placeholders: [], defaultText: "Invoice edited - audit re-run and approval workflow restarted." },

  // ---------------- Record history ----------------
  {
    key: "record_created",
    name: "Created",
    group: GROUPS.HISTORY,
    usedIn: "System Remarks of vendors, contracts and every master (Destination, Weight, Vehicle Type, Customer)",
    placeholders: [userP, dateTimeP, detailP],
    defaultText: "Created by {{user}} on {{dateTime}}[[. {{detail}}]]",
  },
  {
    key: "record_updated",
    name: "Last updated",
    group: GROUPS.HISTORY,
    usedIn: "Same records; replaces the previous 'last updated' part, the 'created' part stays",
    placeholders: [userP, dateTimeP, detailP],
    defaultText: "Last updated by {{user}} on {{dateTime}}[[. {{detail}}]]",
  },
  { key: "detail_bulk_upload", name: "Detail: bulk upload", group: GROUPS.HISTORY, usedIn: "{{detail}} of a record added by bulk upload", placeholders: [], defaultText: "Bulk upload" },
  { key: "detail_added_from_invoice", name: "Detail: added from Add Invoice", group: GROUPS.HISTORY, usedIn: "{{detail}} of a customer added from Add Invoice", placeholders: [], defaultText: "Added from Add Invoice" },
  { key: "detail_contract_type", name: "Detail: contract type", group: GROUPS.HISTORY, usedIn: "{{detail}} of a new contract", placeholders: [P("contractType", "Contract type", "PTL Outbound (Per KG)")], defaultText: "{{contractType}} contract" },
  { key: "detail_rate_matrix_reuploaded", name: "Detail: rate matrix re-uploaded", group: GROUPS.HISTORY, usedIn: "{{detail}} when a contract's rate matrix is uploaded again", placeholders: [P("fileName", "File name", "EKTA_rates_2027.xlsx")], defaultText: "Rate matrix re-uploaded ({{fileName}})" },
];

const BY_KEY = new Map(DEFINITIONS.map((definition) => [definition.key, definition]));
const getDefinition = (key) => BY_KEY.get(key) || null;

module.exports = { GROUPS, DEFINITIONS, getDefinition };
