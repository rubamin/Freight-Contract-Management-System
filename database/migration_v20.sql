/* =====================================================================
   migration_v20.sql - Approval Matrix (Division x Section) and
                       Accounts by Profit Center

   Run against FreightContractDB after migration_v19.sql. Safe to re-run:
   every change is guarded.

   Business rules (Bills Approval Matrix):
     - A Location in the hierarchy is a Profit Center (PC code, e.g. 1001).
     - An SBU that has Approval Matrix rows is an approval "Division"
       (Zinc, Metal). Locations under it take that division automatically.
       Locations under any other SBU (Corporate, Group Entities) get the
       division picked by the uploader on Add Invoice.
     - The Section of an invoice comes from its contract type
       (ContractTypeSections).
     - Discrepancy / ad-hoc invoices: Approver 1 -> Approver 2 -> Accounts.
       Contract-matched and pre-approved invoices go straight to Accounts.
     - Accounts users are set per Profit Center.

   1) PlantLocations.ProfitCenterCode
   2) InvoiceHeader.DivisionSBUID, InvoiceHeader.Section
   3) ContractTypeSections   - contract type -> section
   4) ApprovalMatrix         - one row per Division (SBU) x Section
      ApprovalMatrixUsers    - Processors / Approver 1 / Approver 2
   5) ProfitCenterAccounts   - Accounts users per Location (PC)

   The per-location tables of migration_v14 (ApprovalWorkflowSteps,
   ApprovalWorkflowStepUsers, ApprovalWorkflowSettings) are kept for
   reference but are no longer read when routing invoices.
   ===================================================================== */

-- 0) Older databases still carry the migration_v2 UNIQUE (UserID, PlantID)
--    constraint, which allows only ONE location-only grant (PlantID NULL)
--    per user. Replace it with the filtered index Freight_Invoice_DB.sql
--    defines, so a user can hold any number of location grants.
IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_UserLocationPermission_UserPlant'
           AND parent_object_id = OBJECT_ID(N'[dbo].[UserLocationPermission]'))
    ALTER TABLE [dbo].[UserLocationPermission] DROP CONSTRAINT [UQ_UserLocationPermission_UserPlant];
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_UserLocationPermission_UserPlant'
               AND object_id = OBJECT_ID(N'[dbo].[UserLocationPermission]'))
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_UserLocationPermission_UserPlant]
        ON [dbo].[UserLocationPermission] ([UserID], [PlantID]) WHERE [PlantID] IS NOT NULL;
GO

-- 1) Profit center code on every location ----------------------------------
IF COL_LENGTH('dbo.PlantLocations', 'ProfitCenterCode') IS NULL
    ALTER TABLE [dbo].[PlantLocations] ADD [ProfitCenterCode] [varchar](20) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_PlantLocations_ProfitCenterCode')
    CREATE UNIQUE NONCLUSTERED INDEX [UX_PlantLocations_ProfitCenterCode]
        ON [dbo].[PlantLocations] ([ProfitCenterCode])
        WHERE [ProfitCenterCode] IS NOT NULL;
GO

-- 2) Division and section of each invoice ------------------------------------
IF COL_LENGTH('dbo.InvoiceHeader', 'DivisionSBUID') IS NULL
    ALTER TABLE [dbo].[InvoiceHeader] ADD [DivisionSBUID] [int] NULL;
GO
IF COL_LENGTH('dbo.InvoiceHeader', 'Section') IS NULL
    ALTER TABLE [dbo].[InvoiceHeader] ADD [Section] [varchar](30) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_InvoiceHeader_DivisionSBU')
    ALTER TABLE [dbo].[InvoiceHeader] ADD CONSTRAINT [FK_InvoiceHeader_DivisionSBU]
        FOREIGN KEY ([DivisionSBUID]) REFERENCES [dbo].[SBUs] ([SBUID]);
GO

-- 3) Contract type -> section ------------------------------------------------
IF OBJECT_ID(N'[dbo].[ContractTypeSections]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[ContractTypeSections](
        [ContractType] [varchar](30) NOT NULL,
        [SectionCode] [varchar](30) NOT NULL,
        [UpdatedAt] [datetime] NOT NULL CONSTRAINT [DF_ContractTypeSections_UpdatedAt] DEFAULT (GETDATE()),
        [UpdatedBy] [int] NULL,
        CONSTRAINT [PK_ContractTypeSections] PRIMARY KEY CLUSTERED ([ContractType] ASC),
        CONSTRAINT [CK_ContractTypeSections_Section] CHECK ([SectionCode] IN ('IMPORT_TRANSPORT', 'EXPORT_TRANSPORT', 'DOMESTIC_INBOUND', 'DOMESTIC_OUTBOUND'))
    );

    INSERT INTO [dbo].[ContractTypeSections] ([ContractType], [SectionCode]) VALUES
        ('FTL_OUTBOUND', 'DOMESTIC_OUTBOUND'),
        ('FTL_INBOUND',  'DOMESTIC_INBOUND'),
        ('PTL_OUTBOUND', 'DOMESTIC_OUTBOUND'),
        ('PART_LOAD',    'DOMESTIC_OUTBOUND'),
        ('AD_HOC',       'DOMESTIC_OUTBOUND');
END
GO

-- 4) Approval matrix -----------------------------------------------------------
IF OBJECT_ID(N'[dbo].[ApprovalMatrix]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[ApprovalMatrix](
        [MatrixID] [int] IDENTITY(1,1) NOT NULL,
        [SBUID] [int] NOT NULL,
        [SectionCode] [varchar](30) NOT NULL,
        -- Where additional expenses are booked today (sheet "Remark").
        [ProcessingMode] [varchar](10) NULL,
        [UpdatedAt] [datetime] NOT NULL CONSTRAINT [DF_ApprovalMatrix_UpdatedAt] DEFAULT (GETDATE()),
        [UpdatedBy] [int] NULL,
        CONSTRAINT [PK_ApprovalMatrix] PRIMARY KEY CLUSTERED ([MatrixID] ASC),
        CONSTRAINT [FK_ApprovalMatrix_SBUs] FOREIGN KEY ([SBUID]) REFERENCES [dbo].[SBUs] ([SBUID]),
        CONSTRAINT [UQ_ApprovalMatrix_SBU_Section] UNIQUE ([SBUID], [SectionCode]),
        CONSTRAINT [CK_ApprovalMatrix_Section] CHECK ([SectionCode] IN ('IMPORT_TRANSPORT', 'EXPORT_TRANSPORT', 'DOMESTIC_INBOUND', 'DOMESTIC_OUTBOUND')),
        CONSTRAINT [CK_ApprovalMatrix_ProcessingMode] CHECK ([ProcessingMode] IS NULL OR [ProcessingMode] IN ('MANUAL', 'P2P'))
    );
END
GO

IF OBJECT_ID(N'[dbo].[ApprovalMatrixUsers]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[ApprovalMatrixUsers](
        [MatrixUserID] [int] IDENTITY(1,1) NOT NULL,
        [MatrixID] [int] NOT NULL,
        [MatrixRole] [varchar](20) NOT NULL,
        [UserID] [int] NOT NULL,
        CONSTRAINT [PK_ApprovalMatrixUsers] PRIMARY KEY CLUSTERED ([MatrixUserID] ASC),
        CONSTRAINT [FK_ApprovalMatrixUsers_Matrix] FOREIGN KEY ([MatrixID]) REFERENCES [dbo].[ApprovalMatrix] ([MatrixID]) ON DELETE CASCADE,
        CONSTRAINT [FK_ApprovalMatrixUsers_Users] FOREIGN KEY ([UserID]) REFERENCES [dbo].[Users] ([UserID]),
        CONSTRAINT [UQ_ApprovalMatrixUsers] UNIQUE ([MatrixID], [MatrixRole], [UserID]),
        CONSTRAINT [CK_ApprovalMatrixUsers_Role] CHECK ([MatrixRole] IN ('PROCESSOR', 'APPROVER_1', 'APPROVER_2'))
    );
    CREATE NONCLUSTERED INDEX [IX_ApprovalMatrixUsers_UserID] ON [dbo].[ApprovalMatrixUsers] ([UserID]);
END
GO

-- 5) Accounts per profit center ------------------------------------------------
IF OBJECT_ID(N'[dbo].[ProfitCenterAccounts]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[ProfitCenterAccounts](
        [ProfitCenterAccountID] [int] IDENTITY(1,1) NOT NULL,
        [LocationID] [int] NOT NULL,
        [UserID] [int] NOT NULL,
        [UpdatedAt] [datetime] NOT NULL CONSTRAINT [DF_ProfitCenterAccounts_UpdatedAt] DEFAULT (GETDATE()),
        [UpdatedBy] [int] NULL,
        CONSTRAINT [PK_ProfitCenterAccounts] PRIMARY KEY CLUSTERED ([ProfitCenterAccountID] ASC),
        CONSTRAINT [FK_ProfitCenterAccounts_PlantLocations] FOREIGN KEY ([LocationID]) REFERENCES [dbo].[PlantLocations] ([LocationID]),
        CONSTRAINT [FK_ProfitCenterAccounts_Users] FOREIGN KEY ([UserID]) REFERENCES [dbo].[Users] ([UserID]),
        CONSTRAINT [UQ_ProfitCenterAccounts] UNIQUE ([LocationID], [UserID])
    );
    CREATE NONCLUSTERED INDEX [IX_ProfitCenterAccounts_UserID] ON [dbo].[ProfitCenterAccounts] ([UserID]);
END
GO
