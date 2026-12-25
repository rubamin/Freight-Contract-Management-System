const { Op } = require("sequelize");
const {
  ContractMaster,
  Vendor,
  User,
  ContractRateMatrix,
  ContractCharge,
  ContractZoneRate,
  DestinationMaster,
  VehicleType,
  WeightMaster,
  sequelize
} = require("../models");

// Updated contractInclude with nested rateMatrix associations
const contractInclude = [
  { model: Vendor, as: "vendor" },
  { model: User, as: "creator" },
  { model: User, as: "updater" },
  { 
    model: ContractRateMatrix, 
    as: "rateMatrix",
    include: [
      { model: DestinationMaster, as: "destination" },
      { model: VehicleType, as: "vehicleType" },
      { model: WeightMaster, as: "weight" }
    ]
  },
  { model: ContractCharge, as: "charges" },
  { model: ContractZoneRate, as: "zoneRates" }
];

// "1,2,3" (the Contract List vendor multi-select) or a single id.
const parseIdList = (value) =>
  String(value ?? "")
    .split(",")
    .map((id) => Number(String(id).trim()))
    .filter((id) => Number.isInteger(id) && id > 0);

const isValidDateText = (value) => Boolean(value) && !Number.isNaN(new Date(value).getTime());

const buildWhere = ({
  search = "",
  status = "",
  vendorId = "",
  contractType = "",
  validFrom = "",
  validTo = "",
}) => {
  const where = {};
  const and = [];
  const term = String(search ?? "").trim();

  if (term) {
    // LIKE wildcards typed by the user are matched literally.
    const pattern = `%${term.replace(/[[%_]/g, (char) => `[${char}]`)}%`;
    where[Op.or] = [
      { ContractNo: { [Op.like]: pattern } },
      { ContactPerson: { [Op.like]: pattern } },
      { VendorPAN: { [Op.like]: pattern } },
      { ContractType: { [Op.like]: pattern } },
      { Remarks: { [Op.like]: pattern } },
      // The vendor's name or code.
      {
        VendorID: {
          [Op.in]: sequelize.literal(
            `(SELECT [VendorID] FROM [${Vendor.getTableName()}] WHERE [VendorName] LIKE ${sequelize.escape(pattern)} OR [VendorCode] LIKE ${sequelize.escape(pattern)})`
          ),
        },
      },
    ];
  }

  if (status) {
    where.Status = String(status).toUpperCase();
  }

  const vendorIds = parseIdList(vendorId);
  if (vendorIds.length === 1) {
    where.VendorID = vendorIds[0];
  } else if (vendorIds.length > 1) {
    where.VendorID = { [Op.in]: vendorIds };
  }

  // Validity filter: contracts whose validity overlaps the chosen range.
  if (isValidDateText(validFrom)) {
    and.push({ [Op.or]: [{ ContractEndDate: { [Op.gte]: validFrom } }, { ContractEndDate: null }] });
  }
  if (isValidDateText(validTo)) {
    and.push({ [Op.or]: [{ ContractStartDate: { [Op.lte]: validTo } }, { ContractStartDate: null }] });
  }
  if (and.length) {
    where[Op.and] = and;
  }

  if (contractType) {
    where.ContractType = String(contractType).toUpperCase();
  }

  return where;
};

// 1. Core CRUD Methods for Contracts
const createContract = async (contractData, transaction = null) => {
  return await ContractMaster.create(contractData, { transaction });
};

const updateContract = async (contractId, contractData, transaction = null) => {
  return await ContractMaster.update(contractData, {
    where: { ContractID: contractId },
    transaction,
  });
};

const deleteContract = async (contractId, transaction = null) => {
  return await ContractMaster.destroy({
    where: { ContractID: contractId },
    transaction,
  });
};

const getContractById = async (contractId, transaction = null) => {
  return await ContractMaster.findByPk(contractId, {
    include: contractInclude,
    transaction,
  });
};

// Bug fix (task item 4): ContractNo only needs to be unique per vendor, not
// globally, so this now always scopes the lookup by VendorID too - matching
// the composite unique index on ContractMaster (VendorID, ContractNo).
const getContractByNumber = async (contractNo, vendorId, excludeContractId = null) => {
  const where = { ContractNo: contractNo, VendorID: vendorId };

  if (excludeContractId) {
    where.ContractID = { [Op.ne]: excludeContractId };
  }

  return await ContractMaster.findOne({ where });
};

// A vendor may hold one ACTIVE contract per contract type (e.g. Ekta has
// both an FTL Outbound and a Part Load contract).
const getActiveContract = async ({ vendorId, contractType, excludeContractId = null }) => {
  const where = {
    VendorID: vendorId,
    ContractType: contractType,
    Status: "ACTIVE",
  };

  if (excludeContractId) {
    where.ContractID = { [Op.ne]: excludeContractId };
  }

  return await ContractMaster.findOne({ where });
};

const getAllContracts = async ({
  page = 1,
  pageSize = 10,
  search = "",
  status = "",
  vendorId = "",
  contractType = "",
  validFrom = "",
  validTo = "",
  sortField = "ContractID",
  sortOrder = "DESC",
}) => {
  const offset = (Number(page) - 1) * Number(pageSize);
  const allowedSortFields = [
    "ContractID",
    "ContractNo",
    "ContactPerson",
    "ContractType",
    "VendorID",
    "ContractStartDate",
    "ContractEndDate",
    "Status",
    "CreatedAt",
    "UpdatedAt",
  ];

  if (!allowedSortFields.includes(sortField)) {
    sortField = "ContractID";
  }

  sortOrder = String(sortOrder).toUpperCase() === "ASC" ? "ASC" : "DESC";

  const { count, rows } = await ContractMaster.findAndCountAll({
    where: buildWhere({ search, status, vendorId, contractType, validFrom, validTo }),
    include: contractInclude,
    order: [[sortField, sortOrder]],
    offset,
    limit: Number(pageSize),
    distinct: true,
  });

  return {
    totalRecords: count,
    page: Number(page),
    pageSize: Number(pageSize),
    data: rows,
  };
};

// 2. Base Master Models Select Methods
const getVendorById = async (vendorId) => {
  return await Vendor.findByPk(vendorId);
};

// 3. Automated Check-or-Create Methods for Excel Import Processing Flow
const findOrCreateVehicleType = async ({ VehicleName, Capacity, Unit }, transaction = null) => {
  const execute = async (t) => {
    const existing = await VehicleType.findOne({ where: { VehicleName }, transaction: t });
    if (existing) return existing;

    return await VehicleType.create(
      { VehicleName, Capacity, Unit },
      { transaction: t }
    );
  };

  if (transaction) {
    return execute(transaction);
  }

  return await sequelize.transaction(execute);
};

// Used by the Excel rate-matrix import path (task item 7: Pincode removed
// entirely; District auto-fills via DestinationMaster's beforeValidate
// hook, so it isn't set here directly).
const findOrCreateDestination = async ({ City, State }, transaction = null) => {
  const execute = async (t) => {
    const normalizedState = State || "Gujarat";
    const existing = await DestinationMaster.findOne({
      where: { City, State: normalizedState },
      transaction: t,
    });
    if (existing) return existing;

    return await DestinationMaster.create(
      { City, State: normalizedState },
      { transaction: t }
    );
  };

  if (transaction) {
    return execute(transaction);
  }

  return await sequelize.transaction(execute);
};

// Simplified from a FromWeight/ToWeight range to a single Weight value
// (task item 9).
const findOrCreateWeight = async ({ Weight, WeightUnit }, transaction = null) => {
  const execute = async (t) => {
    const normalizedUnit = WeightUnit || "MT";
    const existing = await WeightMaster.findOne({
      where: { Weight, WeightUnit: normalizedUnit },
      transaction: t,
    });
    if (existing) return existing;

    return await WeightMaster.create(
      { Weight, WeightUnit: normalizedUnit },
      { transaction: t }
    );
  };

  if (transaction) {
    return execute(transaction);
  }

  return await sequelize.transaction(execute);
};

// 4. Rate Matrix Insertion and Cleanup Methods
const clearRateMatrixByContractId = async (contractId, transaction = null) => {
  return await ContractRateMatrix.destroy({
    where: { ContractID: contractId },
    transaction
  });
};

const createRateMatrixEntry = async (matrixEntryData, transaction = null) => {
  return await ContractRateMatrix.create(matrixEntryData, { transaction });
};

// Charges and zone rates are always replaced together with the rate matrix
// when a contract Excel is (re)uploaded.
const replaceContractCharges = async (contractId, charges, transaction = null) => {
  await ContractCharge.destroy({ where: { ContractID: contractId }, transaction });
  if (!charges.length) return;
  await ContractCharge.bulkCreate(
    charges.map((charge) => ({ ...charge, ContractID: contractId })),
    { transaction }
  );
};

const replaceContractZoneRates = async (contractId, zoneRates, transaction = null) => {
  await ContractZoneRate.destroy({ where: { ContractID: contractId }, transaction });
  if (!zoneRates.length) return;
  await ContractZoneRate.bulkCreate(
    zoneRates.map((zoneRate) => ({ ...zoneRate, ContractID: contractId })),
    { transaction }
  );
};

// 5. Additional Contract Calculation Rules Handling Methods

const getRateMatrixByContractId = async (contractId, transaction = null) => {
  return await ContractRateMatrix.findAll({
    where: { ContractID: contractId },
    include: [
      { model: DestinationMaster, as: "destination" }, 
      { model: VehicleType, as: "vehicleType" },
      { model: WeightMaster, as: "weight" }
    ],
    transaction
  });
};

const updateRateMatrixEntry = async (contractRateMatrixId, baseRate, transaction = null) => {
  return await ContractRateMatrix.update(
    { BaseRate: baseRate },
    {
      where: { RateID: contractRateMatrixId },
      transaction,
    }
  );
};

module.exports = {
  createContract,
  updateContract,
  deleteContract,
  getContractById,
  getContractByNumber,
  getActiveContract,
  getAllContracts,
  getVendorById,
  
  findOrCreateVehicleType,
  findOrCreateDestination,
  findOrCreateWeight,
  clearRateMatrixByContractId,
  createRateMatrixEntry,
  replaceContractCharges,
  replaceContractZoneRates,

  getRateMatrixByContractId,
  updateRateMatrixEntry,
};
